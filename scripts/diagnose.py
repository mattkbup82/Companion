"""Quick health check of LiveKit Inference with this project's keys. Prints what works and what fails."""

import asyncio
import os

import aiohttp

from livekit.agents import ChatContext, inference

KEY = os.environ.get("LIVEKIT_API_KEY", "").strip()
SECRET = os.environ.get("LIVEKIT_API_SECRET", "").strip()


async def test_llm(http: aiohttp.ClientSession) -> None:
    chat = ChatContext()
    chat.add_message(role="user", content="Say OK.")
    llm = inference.LLM(model="openai/gpt-5-mini", api_key=KEY, api_secret=SECRET, http_session=http)
    out = ""
    async with llm.chat(chat_ctx=chat) as stream:
        async for chunk in stream:
            if chunk.delta and chunk.delta.content:
                out += chunk.delta.content
    print(f"LLM ok: {out.strip()[:40]!r}")


async def test_tts(http: aiohttp.ClientSession) -> None:
    tts = inference.TTS(model="xai/tts-1", voice="ara", language="en", api_key=KEY, api_secret=SECRET, http_session=http)
    n = 0
    async with tts.synthesize("Testing.") as stream:
        async for _ in stream:
            n += 1
    await tts.aclose()
    print(f"TTS ok: {n} audio chunks")


async def main() -> None:
    async with aiohttp.ClientSession() as http:
        for name, fn in (("LLM", test_llm), ("TTS", test_tts)):
            try:
                await asyncio.wait_for(fn(http), timeout=40)
            except Exception as e:
                print(f"{name} FAILED: {e!r}")


asyncio.run(main())
