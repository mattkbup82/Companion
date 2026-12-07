import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { passwordOk } from "@/lib/auth";
import { DEFAULT_PERSONA } from "@/lib/defaultPersona";
import { getSettings } from "@/lib/settings";
import { DEFAULT_VOICES, validVoice } from "@/lib/voices";
import { createMemoryToken } from "@/lib/memoryToken";

export const runtime = "nodejs";

const MODELS = ["gpt-live", "grok", "venice"] as const;
type Model = (typeof MODELS)[number];

// LemonSlice's sample face, used until public/avatar.jpg exists.
const FALLBACK_IMAGE_URL =
  "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/resized-image-MsYROR20dQfBG4KOLMe0pR7t34TSB0.jpg";

async function resolveImageUrl(request: NextRequest, saved?: string): Promise<string> {
  if (saved) return saved;
  if (process.env.AVATAR_IMAGE_URL) return process.env.AVATAR_IMAGE_URL;
  const candidate = `${request.nextUrl.origin}/avatar.jpg`;
  try {
    const res = await fetch(candidate, { method: "HEAD", cache: "no-store" });
    if (res.ok) return candidate;
  } catch {
    // fall through
  }
  return FALLBACK_IMAGE_URL;
}

export async function POST(request: NextRequest) {
  let body: { password?: string; model?: string } = {};
  try {
    body = await request.json();
  } catch {
    // empty body
  }

  if (!passwordOk(body.password)) {
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    return NextResponse.json(
      { error: "Server is missing LIVEKIT_URL, LIVEKIT_API_KEY or LIVEKIT_API_SECRET" },
      { status: 500 },
    );
  }

  const agentName = (process.env.AGENT_NAME ?? "companion").trim();
  const model: Model = MODELS.includes(body.model as Model) ? (body.model as Model) : "gpt-live";
  const settings = await getSettings();
  const imageUrl = await resolveImageUrl(request, settings.imageUrl);
  const persona = settings.persona || DEFAULT_PERSONA;
  const savedVoice = settings.voices?.[model];
  const voice = validVoice(model, savedVoice) ? savedVoice : DEFAULT_VOICES[model];
  const metadata = JSON.stringify({
    model,
    imageUrl,
    persona,
    voice,
    memory: settings.memory ?? "",
    memoryUrl: `${request.nextUrl.origin}/api/memory`,
    memoryToken: createMemoryToken(),
  });

  const roomName = `room-${Date.now()}`;
  const identity = `matt-${Math.random().toString(36).slice(2, 8)}`;

  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity,
    name: "Matt",
    ttl: "1h",
  });
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
  at.roomConfig = new RoomConfiguration({
    metadata,
    // Deliver the avatar's audio and video as one stream so they stay lip-synced.
    syncStreams: true,
    agents: [new RoomAgentDispatch({ agentName, metadata })],
  });

  return NextResponse.json({ token: await at.toJwt(), serverUrl: LIVEKIT_URL });
}
