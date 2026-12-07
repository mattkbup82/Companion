"""
Companion agent: LemonSlice avatar face + a swappable brain.

The brain, face and personality are picked per call from the web page (sent in
the dispatch metadata). Fallbacks: DEFAULT_MODEL env var / "gpt-live",
LemonSlice's sample face, and persona.md.

  gpt-live  -> OpenAI GPT-Live (full-duplex speech-to-speech, most natural flow)
  grok      -> xAI Grok Voice (speech-to-speech, turn-based)
  venice    -> Venice Uncensored (text model; chained ears -> brain -> voice)

Env vars (set as LiveKit Cloud secrets):
  LEMONSLICE_API_KEY   required
  VENICE_API_KEY       only needed for the "venice" option
  DEFAULT_MODEL        optional
  AVATAR_IDLE_TIMEOUT  optional, seconds (default 300)
  USER_AWAY_TIMEOUT    optional, seconds of silence before hanging up (default 300)
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import pathlib
import re

from dotenv import load_dotenv

from livekit import agents, rtc
from livekit.agents import Agent, AgentServer, AgentSession, TurnHandlingOptions, inference, room_io, utils
from livekit.plugins import lemonslice, noise_cancellation, openai

_REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
load_dotenv(_REPO_ROOT / ".env.local")
load_dotenv(_REPO_ROOT / ".env")

logger = logging.getLogger("companion")

AGENT_NAME = os.getenv("AGENT_NAME", "companion")

# Fallback face until a custom avatar image is uploaded (LemonSlice's sample image).
DEFAULT_IMAGE_URL = "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/resized-image-MsYROR20dQfBG4KOLMe0pR7t34TSB0.jpg"

PERSONA_FILE = pathlib.Path(__file__).resolve().parent / "persona.md"

MODELS = ("gpt-live", "grok", "venice")


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def load_persona() -> str:
    return PERSONA_FILE.read_text(encoding="utf-8").strip()


DEFAULT_VOICES = {"gpt-live": "marin", "grok": "eve", "venice": "ara"}
GROK_VOICES = {"eve", "ara", "sal", "rex", "leo", "aurora", "luna", "liora", "carina", "celeste"}
_VOICE_RE = re.compile(r"^[a-z0-9_-]{1,40}$")


def build_session(model: str, voice: str | None = None) -> AgentSession:
    away = float(_int_env("USER_AWAY_TIMEOUT", 300))
    if not voice or not _VOICE_RE.match(voice):
        voice = DEFAULT_VOICES.get(model, "marin")

    if model == "grok":
        return AgentSession(
            llm=inference.RealtimeModel("xai/grok-voice-3.0", voice=voice),
            user_away_timeout=away,
        )

    if model == "venice" and not os.getenv("VENICE_API_KEY"):
        # No Venice account set up yet: use Grok instead of failing the call.
        logger.warning("VENICE_API_KEY not set, falling back to Grok Voice")
        return build_session("grok", voice if voice in GROK_VOICES else None)

    if model == "venice":
        api_key = os.environ["VENICE_API_KEY"]
        return AgentSession(
            stt=inference.STT(model="deepgram/nova-3", language="en"),
            llm=openai.LLM(
                model="venice-uncensored",
                base_url="https://api.venice.ai/api/v1",
                api_key=api_key,
            ),
            tts=inference.TTS(model="xai/tts-1", voice=voice, language="en"),
            turn_handling=TurnHandlingOptions(
                interruption={"resume_false_interruption": True},
            ),
            user_away_timeout=away,
        )

    # Default: GPT-Live, full duplex (listens and talks at the same time).
    return AgentSession(
        llm=inference.DuplexModel(os.getenv("GPT_LIVE_MODEL", "openai/gpt-live-1"), voice=voice),
        user_away_timeout=away,
    )


class Companion(Agent):
    def __init__(self, persona: str) -> None:
        super().__init__(instructions=persona)


server = AgentServer()


@server.rtc_session(agent_name=AGENT_NAME)
async def companion_agent(ctx: agents.JobContext) -> None:
    meta: dict = {}
    try:
        meta = json.loads(ctx.job.metadata or "{}")
    except json.JSONDecodeError:
        pass

    model = meta.get("model") or os.getenv("DEFAULT_MODEL", "gpt-live")
    if model not in MODELS:
        model = "gpt-live"
    image_url = meta.get("imageUrl") or DEFAULT_IMAGE_URL
    # Personality comes from the app's Settings screen; persona.md is the fallback.
    persona = meta.get("persona")
    if not isinstance(persona, str) or not persona.strip():
        persona = load_persona()
    persona = persona.strip()[:8000]
    logger.info("starting call", extra={"model": model})

    voice = meta.get("voice") if isinstance(meta.get("voice"), str) else None
    session = build_session(model, voice)

    # Hang up after a long stretch of silence so a forgotten call doesn't burn paid minutes.
    @session.on("user_state_changed")
    def _on_user_state(ev) -> None:
        if ev.new_state == "away":
            logger.info("user away, ending call")
            ctx.shutdown(reason="user away")

    await ctx.connect()

    avatar = lemonslice.AvatarSession(
        agent_image_url=image_url,
        agent_prompt="A woman talking naturally and expressively.",
        idle_timeout=_int_env("AVATAR_IDLE_TIMEOUT", 300),
        simulcast=True,
    )
    await avatar.start(session, room=ctx.room)

    # If the avatar leaves (idle timeout, error), end the whole call too.
    @ctx.room.on("participant_disconnected")
    def _on_left(p: rtc.RemoteParticipant) -> None:
        if p.kind == rtc.ParticipantKind.PARTICIPANT_KIND_AGENT:
            logger.info("avatar left, ending call")
            ctx.shutdown(reason="avatar left")

    await session.start(
        room=ctx.room,
        agent=Companion(persona),
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=noise_cancellation.BVC(),
            ),
            audio_output=False,
        ),
    )

    await utils.wait_for_agent(ctx.room)
    # Short pause so the phone has her audio playing before she starts talking.
    await asyncio.sleep(1.5)
    await session.generate_reply()


if __name__ == "__main__":
    agents.cli.run_app(server)
