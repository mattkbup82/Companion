import { del, list, put } from "@vercel/blob";

export type Settings = {
  persona?: string;
  imageUrl?: string;
  voices?: Record<string, string>;
  memory?: string;
};

const SETTINGS_PREFIX = "companion/settings-";
const AVATAR_PREFIX = "companion/avatar-";
export const MAX_PERSONA_CHARS = 6000;
export const MAX_MEMORY_CHARS = 4000;

/** True once a Vercel Blob store is connected to the project. */
export function storageReady(): boolean {
  return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
}

async function newest(prefix: string) {
  const { blobs } = await list({ prefix });
  return blobs.sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt));
}

export async function getSettings(): Promise<Settings> {
  if (!storageReady()) return {};
  try {
    const [latest] = await newest(SETTINGS_PREFIX);
    if (!latest) return {};
    const res = await fetch(latest.url, { cache: "no-store" });
    if (!res.ok) return {};
    const data = (await res.json()) as Settings;
    return {
      persona: typeof data.persona === "string" ? data.persona : undefined,
      imageUrl: typeof data.imageUrl === "string" ? data.imageUrl : undefined,
      voices: data.voices && typeof data.voices === "object" ? data.voices : undefined,
      memory: typeof data.memory === "string" ? data.memory : undefined,
    };
  } catch (e) {
    console.error("getSettings failed", e);
    return {};
  }
}

/** Writes a new settings file (merged with the current one) and removes old ones. */
export async function saveSettings(patch: Settings): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  // Each save is a new file, so cached copies of older ones never get served.
  await put(`${SETTINGS_PREFIX}${Date.now()}.json`, JSON.stringify(next), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: true,
  });
  const all = await newest(SETTINGS_PREFIX);
  const old = all.slice(1).map((b) => b.url);
  if (old.length) await del(old);
  return next;
}

export async function saveAvatar(file: Blob): Promise<string> {
  const blob = await put(`${AVATAR_PREFIX}${Date.now()}.jpg`, file, {
    access: "public",
    contentType: "image/jpeg",
    addRandomSuffix: true,
  });
  await saveSettings({ imageUrl: blob.url });
  const all = await newest(AVATAR_PREFIX);
  const old = all.filter((b) => b.url !== blob.url).map((b) => b.url);
  if (old.length) await del(old);
  return blob.url;
}
