import { createHmac, timingSafeEqual } from "node:crypto";

// Short-lived token the agent uses to save memory notes after a call.
// Signed with the LiveKit API secret, which only this app and LiveKit know.
const TTL_MS = 4 * 60 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", process.env.LIVEKIT_API_SECRET ?? "").update(payload).digest("base64url");
}

export function createMemoryToken(): string {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyMemoryToken(token: unknown): boolean {
  if (typeof token !== "string" || !process.env.LIVEKIT_API_SECRET) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp: number };
    return typeof exp === "number" && Date.now() < exp;
  } catch {
    return false;
  }
}
