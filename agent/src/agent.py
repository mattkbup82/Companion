"""
Companion agent: LemonSlice avatar face + a swappable brain.

The brain, face and personality are picked per call from the web page (sent in
the dispatch metadata). Fallbacks: DEFAULT_MODEL env var / "gpt-live",
LemonSlice's sample face, and persona.md.

  gpt-live   -> OpenAI GPT-Live (full-duplex speech-to-speech, most natural flow)
  grok       -> xAI Grok Voice (speech-to-speech, turn-based)
  grok-text, deepseek, kimi, venice
             -> text models, chained ears -> brain -> voice, any TTS voice

Env vars (set as LiveKit Cloud secrets):
  LEMONSLICE_API_KEY   required
  VENICE_API_KEY       only needed for the "venice" option
  DEFAULT_MODEL        optional
  AVATAR_IDLE_TIMEOUT  optional, seconds (default 300)
  USER_AWAY_TIMEOUT    optional, seconds of silence before hanging up (default 300)
"""

from __future__ import annotations

import asyncio
import datetime
import json
import logging
import os
import pathlib
import re

from dotenv import load_dotenv

from livekit import agents, rtc
import aiohttp

from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    ChatContext,
    TurnHandlingOptions,
    inference,
    room_io,
    utils,
)
from livekit.plugins import lemonslice, noise_cancellation, openai

_REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
load_dotenv(_REPO_ROOT / ".env.local")
load_dotenv(_REPO_ROOT / ".env")

logger = logging.getLogger("companion")

AGENT_NAME = os.getenv("AGENT_NAME", "companion")

# Fallback face until a custom avatar image is uploaded (LemonSlice's sample image).
DEFAULT_IMAGE_URL = "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/resized-image-MsYROR20dQfBG4KOLMe0pR7t34TSB0.jpg"

PERSONA_FILE = pathlib.Path(__file__).resolve().parent / "persona.md"

MODELS = ("gpt-live", "grok", "grok-text", "deepseek", "kimi", "venice")

# Text models (chained: ears -> brain -> voice) served through LiveKit Inference.
TEXT_LLMS = {
    "grok-text": "xai/grok-4.20-0309-non-reasoning",
    "deepseek": "deepseek-ai/deepseek-v4.1-flash-1017",
    "kimi": "moonshotai/kimi-k2.6",
}


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def load_persona() -> str:
    return PERSONA_FILE.read_text(encoding="utf-8").strip()


DEFAULT_VOICES = {"gpt-live": "marin", "grok": "eve", "text": "xai/tts-1:ara"}
GROK_VOICES = {"eve", "ara", "sal", "rex", "leo", "aurora", "luna", "liora", "carina", "celeste"}
_VOICE_RE = re.compile(r"^[a-z0-9_-]{1,40}$")
# Text-model voices look like "<tts model>:<voice>", e.g. "deepgram/aura-2:thalia".
_TTS_VOICE_RE = re.compile(r"^[a-z0-9./_-]{1,60}:[A-Za-z0-9_-]{1,40}$")


def build_tts(voice: str | None) -> inference.TTS:
    if not voice or not _TTS_VOICE_RE.match(voice):
        voice = DEFAULT_VOICES["text"]
    tts_model, tts_voice = voice.split(":", 1)
    return inference.TTS(model=tts_model, voice=tts_voice, language="en")


def chained_session(llm, voice: str | None, away: float) -> AgentSession:
    return AgentSession(
        stt=inference.STT(model="deepgram/nova-3", language="en"),
        llm=llm,
        tts=build_tts(voice),
        turn_handling=TurnHandlingOptions(
            interruption={"resume_false_interruption": True},
        ),
        user_away_timeout=away,
    )


def build_session(model: str, voice: str | None = None) -> AgentSession:
    away = float(_int_env("USER_AWAY_TIMEOUT", 300))

    if model == "venice" and not os.getenv("VENICE_API_KEY"):
        # No Venice account set up yet: use Grok 4.20 text instead of failing the call.
        logger.warning("VENICE_API_KEY not set, falling back to Grok 4.20")
        model = "grok-text"

    if model == "venice":
        llm = openai.LLM(
            model="venice-uncensored",
            base_url="https://api.venice.ai/api/v1",
            api_key=os.environ["VENICE_API_KEY"],
        )
        return chained_session(llm, voice, away)

    if model in TEXT_LLMS:
        return chained_session(inference.LLM(model=TEXT_LLMS[model]), voice, away)

    if not voice or not _VOICE_RE.match(voice):
        voice = DEFAULT_VOICES.get(model, "marin")

    if model == "grok":
        return AgentSession(
            llm=inference.RealtimeModel("xai/grok-voice-3.0", voice=voice),
            user_away_timeout=away,
        )

    # Default: GPT-Live, full duplex (listens and talks at the same time).
    return AgentSession(
        llm=inference.DuplexModel(os.getenv("GPT_LIVE_MODEL", "openai/gpt-live-1"), voice=voice),
        user_away_timeout=away,
    )


# Always added after the editable personality, so these can't be edited away by accident.
CALL_FACTS = """
# Facts about this call (always true)
- Matt called you and you picked up. He reached out to you, not the other way around.
- You can only hear him. You cannot see him at all: his camera isn't connected. Never comment on how he looks, what he's wearing, his expression, or what's around him. If he asks whether you can see him, say no.
""".strip()

GREETING = (
    "Matt just called you and you picked up. Greet him briefly and naturally, like a friend "
    "answering a call. If you remember something recent about him, you can bring it up. "
    "Don't act surprised that he called."
)

MEMORY_MODEL = "openai/gpt-5-mini"
MAX_MEMORY_CHARS = 4000

MEMORY_PROMPT = """You keep the memory notes that an AI companion named in the personality uses to remember Matt between calls.

You get the current notes and the transcript of the call that just ended. Write the updated notes:
- Keep everything still true from the current notes. Update anything the call changed.
- Add durable things Matt shared: his life, work, schedule, plans, people he mentions, likes and dislikes, inside jokes, things he asked her to remember, and what you two talked about.
- End with one line: "Last call: <date> - <one-sentence summary>". Replace any older "Last call" line.
- Short bullet points, plain text, under 300 words. Only facts from the notes or the transcript. Don't invent anything.
- Output only the notes."""


def build_instructions(persona: str, memory: str) -> str:
    parts = [persona.strip(), CALL_FACTS]
    if memory.strip():
        parts.append("# What you remember about Matt from past calls\n" + memory.strip())
    else:
        parts.append("# What you remember about Matt\nNothing yet. This is your first real conversation.")
    return "\n\n".join(parts)


def transcript_text(session: AgentSession) -> str:
    lines = []
    for item in session.history.items:
        if getattr(item, "type", None) != "message" or item.role not in ("user", "assistant"):
            continue
        text = (item.text_content or "").strip()
        if text:
            lines.append(f"{'Matt' if item.role == 'user' else 'Her'}: {text}")
    return "\n".join(lines)


async def summarize_memory(old_memory: str, transcript: str, today: str) -> str | None:
    chat = ChatContext()
    chat.add_message(role="system", content=MEMORY_PROMPT)
    chat.add_message(
        role="user",
        content=f"Today's date: {today}\n\nCurrent notes:\n{old_memory or '(none)'}\n\nTranscript:\n{transcript}",
    )
    out = ""
    async with inference.LLM(model=MEMORY_MODEL).chat(chat_ctx=chat) as stream:
        async for chunk in stream:
            if chunk.delta and chunk.delta.content:
                out += chunk.delta.content
    out = out.strip()
    return out[:MAX_MEMORY_CHARS] if out else None


async def save_memory(url: str, token: str, memory: str) -> None:
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as http:
        async with http.post(url, json={"token": token, "memory": memory}) as res:
            if res.status != 200:
                logger.warning("saving memory failed: %s %s", res.status, await res.text())


class Companion(Agent):
    def __init__(self, persona: str) -> None:
        super().__init__(instructions=persona)


# Extra time at the end of a call so memory can be saved.
server = AgentServer(shutdown_process_timeout=60.0)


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
    memory = meta.get("memory") if isinstance(meta.get("memory"), str) else ""
    memory_url = meta.get("memoryUrl")
    memory_token = meta.get("memoryToken")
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
        agent=Companion(build_instructions(persona, memory)),
        # Never upload call audio or transcripts to LiveKit Cloud, whatever the project setting says.
        record=False,
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=noise_cancellation.BVC(),
            ),
            audio_output=False,
        ),
    )

    # After the call, update her memory notes from the conversation.
    async def _remember(_reason: str) -> None:
        if not (isinstance(memory_url, str) and isinstance(memory_token, str)):
            return
        transcript = transcript_text(session)
        if transcript.count("Matt:") < 2:
            return  # too short to learn anything
        try:
            today = datetime.date.today().isoformat()
            updated = await summarize_memory(memory, transcript[-30000:], today)
            if updated:
                await save_memory(memory_url, memory_token, updated)
                logger.info("memory saved")
        except Exception:
            logger.exception("updating memory failed")

    ctx.add_shutdown_callback(_remember)

    await utils.wait_for_agent(ctx.room)
    # Short pause so the phone has her audio playing before she starts talking.
    await asyncio.sleep(1.5)
    await session.generate_reply(instructions=GREETING)


if __name__ == "__main__":
    agents.cli.run_app(server)
