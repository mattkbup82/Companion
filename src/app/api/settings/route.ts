import { type NextRequest, NextResponse } from "next/server";
import { passwordOk } from "@/lib/auth";
import { DEFAULT_PERSONA } from "@/lib/defaultPersona";
import { MAX_MEMORY_CHARS, MAX_PERSONA_CHARS, getSettings, saveSettings, storageReady } from "@/lib/settings";
import { DEFAULT_VOICES, VOICE_OPTIONS, validVoice } from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { password } -> current settings. POST { password, persona } -> save persona. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    password?: string;
    persona?: string;
    reset?: boolean;
    voices?: Record<string, unknown>;
    memory?: string;
  };
  if (!passwordOk(body.password)) {
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }

  const ready = storageReady();

  if (body.voices && typeof body.voices === "object") {
    if (!ready) {
      return NextResponse.json(
        { error: "Storage isn't connected yet, so changes can't be saved." },
        { status: 400 },
      );
    }
    const current = (await getSettings()).voices ?? {};
    const voices: Record<string, string> = { ...current };
    for (const [model, voice] of Object.entries(body.voices)) {
      if (validVoice(model, voice)) voices[model] = voice;
    }
    await saveSettings({ voices });
  }

  if (typeof body.memory === "string") {
    if (!ready) {
      return NextResponse.json(
        { error: "Storage isn't connected yet, so changes can't be saved." },
        { status: 400 },
      );
    }
    await saveSettings({ memory: body.memory.trim().slice(0, MAX_MEMORY_CHARS) });
  }

  if (typeof body.persona === "string" || body.reset) {
    if (!ready) {
      return NextResponse.json(
        { error: "Storage isn't connected yet, so changes can't be saved." },
        { status: 400 },
      );
    }
    const persona = body.reset ? "" : body.persona!.trim().slice(0, MAX_PERSONA_CHARS);
    await saveSettings({ persona });
  }

  const s = await getSettings();
  return NextResponse.json({
    storage: ready,
    persona: s.persona || DEFAULT_PERSONA,
    imageUrl: s.imageUrl ?? null,
    voices: { ...DEFAULT_VOICES, ...(s.voices ?? {}) },
    voiceOptions: VOICE_OPTIONS,
    memory: s.memory ?? "",
    maxMemoryChars: MAX_MEMORY_CHARS,
    maxPersonaChars: MAX_PERSONA_CHARS,
  });
}
