import { type NextRequest, NextResponse } from "next/server";
import { passwordOk } from "@/lib/auth";
import { DEFAULT_PERSONA } from "@/lib/defaultPersona";
import { MAX_PERSONA_CHARS, getSettings, saveSettings, storageReady } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { password } -> current settings. POST { password, persona } -> save persona. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    password?: string;
    persona?: string;
    reset?: boolean;
  };
  if (!passwordOk(body.password)) {
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }

  const ready = storageReady();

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
    maxPersonaChars: MAX_PERSONA_CHARS,
  });
}
