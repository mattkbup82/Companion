"""
Records a short sample of every voice in src/lib/voice-list.json into
public/voice-previews/, so the Settings screen can play them without a call.

Runs in GitHub Actions (see .github/workflows/voice-previews.yml), which has the
LiveKit keys. Existing samples are kept; set FORCE=1 to re-record all of them.

Run from the agent folder so it uses the agent's packages:
  cd agent && uv run python ../scripts/make_previews.py
"""

from __future__ import annotations

import asyncio
import json
import os
import pathlib
import re
import subprocess
import sys

import aiohttp

from livekit import rtc
from livekit.agents import inference

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "voice-previews"
SAMPLE = "Hey, it's me. I just did my nails this bright electric blue and I'm kind of obsessed. So, what are you up to tonight?"
FORCE = os.getenv("FORCE") == "1"


def file_name(voice_id: str) -> str:
    # Must match previewUrl() in src/lib/voices.ts
    return re.sub(r"[^a-z0-9]+", "-", voice_id.lower()).strip("-") + ".mp3"


def all_voice_ids() -> list[str]:
    data = json.loads((ROOT / "src" / "lib" / "voice-list.json").read_text())
    ids = [o["id"] for g in data["ttsGroups"] for o in g["options"]]
    ids += [f"xai/tts-1:{o['id']}" for o in data["grokVoice"]]
    return sorted(set(ids))


def clean_credentials() -> tuple[str, str]:
    """Trim stray spaces/line breaks that can sneak into pasted secrets."""
    out = []
    for name in ("LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "LIVEKIT_URL"):
        raw = os.getenv(name, "")
        clean = raw.strip()
        if raw != clean:
            print(f"note: {name} had extra spaces or line breaks; trimmed them")
        if not clean:
            print(f"note: {name} is empty")
        os.environ[name] = clean
        out.append(clean)
    return out[0], out[1]


API_KEY, API_SECRET = "", ""


async def record(http: aiohttp.ClientSession, voice_id: str) -> None:
    out = OUT / file_name(voice_id)
    if out.exists() and not FORCE:
        return
    model, voice = voice_id.split(":", 1)
    tts = inference.TTS(
        model=model, voice=voice, language="en", http_session=http, api_key=API_KEY, api_secret=API_SECRET
    )
    try:
        frames: list[rtc.AudioFrame] = []
        async with tts.synthesize(SAMPLE) as stream:
            async for ev in stream:
                frames.append(ev.frame)
        if not frames:
            raise RuntimeError("no audio returned")
        wav = rtc.combine_audio_frames(frames).to_wav_bytes()
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-b:a", "64k", str(out)],
            input=wav,
            check=True,
        )
    finally:
        await tts.aclose()


async def main() -> int:
    global API_KEY, API_SECRET
    API_KEY, API_SECRET = clean_credentials()
    print(f"key starts with {API_KEY[:3]!r}, length {len(API_KEY)}; secret length {len(API_SECRET)}")
    OUT.mkdir(parents=True, exist_ok=True)
    ids = all_voice_ids()
    failed: list[str] = []
    sem = asyncio.Semaphore(4)

    async with aiohttp.ClientSession() as http:

        async def one(vid: str) -> None:
            async with sem:
                try:
                    await asyncio.wait_for(record(http, vid), timeout=60)
                    print(f"ok    {vid}")
                except Exception as e:  # keep going; report at the end
                    failed.append(vid)
                    print(f"FAIL  {vid}: {e!r}")

        await asyncio.gather(*(one(v) for v in ids))

    print(f"\n{len(ids) - len(failed)}/{len(ids)} voices have samples.")
    if failed:
        print("These voices failed (they may not exist, so consider removing them):")
        for v in sorted(failed):
            print(f"  {v}")
    return 1 if len(failed) == len(ids) else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
