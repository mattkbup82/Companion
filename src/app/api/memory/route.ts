import { type NextRequest, NextResponse } from "next/server";
import { verifyMemoryToken } from "@/lib/memoryToken";
import { MAX_MEMORY_CHARS, saveSettings, storageReady } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Called by the agent after a call: { token, memory }. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { token?: string; memory?: string };
  if (!verifyMemoryToken(body.token)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  if (!storageReady()) {
    return NextResponse.json({ error: "Storage not connected" }, { status: 400 });
  }
  if (typeof body.memory !== "string") {
    return NextResponse.json({ error: "No memory text" }, { status: 400 });
  }
  await saveSettings({ memory: body.memory.trim().slice(0, MAX_MEMORY_CHARS) });
  return NextResponse.json({ ok: true });
}
