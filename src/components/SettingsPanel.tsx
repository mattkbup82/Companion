"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { previewUrl } from "@/lib/voices";

type VoiceOption = { id: string; label: string };
type VoiceSetting = { key: string; label: string; groups: { group: string; options: VoiceOption[] }[] };

type Loaded = {
  storage: boolean;
  persona: string;
  imageUrl: string | null;
  maxPersonaChars: number;
  voices: Record<string, string>;
  voiceSettings: VoiceSetting[];
  memory: string;
  maxMemoryChars: number;
};



/** Shrinks a phone photo to a reasonable JPEG before upload. */
async function shrinkImage(file: File, maxSide = 1280): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process the photo");
  ctx.drawImage(bitmap, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process the photo"))), "image/jpeg", 0.9),
  );
}

export function SettingsPanel({ password, onClose }: { password: string; onClose: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [persona, setPersona] = useState("");
  const [memory, setMemory] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const playPreview = (key: string, voice: string) => {
    const url = previewUrl(key, voice);
    if (!url) return;
    audioRef.current?.pause();
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play().catch(() => setError("No sample for this voice yet. Try again in a few minutes."));
  };

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, ...body }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      return json as Loaded;
    },
    [password],
  );

  useEffect(() => {
    post({})
      .then((d) => {
        setData(d);
        setPersona(d.persona);
        setMemory(d.memory);
      })
      .catch((e: Error) => setError(e.message));
  }, [post]);

  const savePersona = async (reset = false) => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const d = await post(reset ? { reset: true } : { persona });
      setData(d);
      setPersona(d.persona);
      setStatus(reset ? "Personality reset to the original." : "Saved. Takes effect on your next call.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveMemory = async (text: string) => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const d = await post({ memory: text });
      setData(d);
      setMemory(d.memory);
      setStatus(text ? "Memory saved." : "Memory cleared. She'll start fresh next call.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveVoice = async (key: string, voice: string) => {
    playPreview(key, voice);
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const d = await post({ voices: { [key]: voice } });
      setData(d);
      setStatus("Voice saved. Takes effect on your next call.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (file: File) => {
    setBusy(true);
    setError(null);
    setStatus("Uploading photo...");
    try {
      const jpeg = await shrinkImage(file);
      const form = new FormData();
      form.append("password", password);
      form.append("image", jpeg, "avatar.jpg");
      const res = await fetch("/api/settings/image", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      setData((d) => (d ? { ...d, imageUrl: json.imageUrl } : d));
      setStatus("New face saved. Takes effect on your next call.");
    } catch (e) {
      setStatus(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full max-w-md px-2">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Settings</h1>
        <Button variant="outline" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>

      {!data && !error ? <p className="text-sm text-muted-foreground">Loading...</p> : null}

      {data && !data.storage ? (
        <p className="text-sm text-amber-500">
          Storage isn&apos;t connected yet, so changes can&apos;t be saved. Connect a Blob store to this project in
          Vercel, then redeploy.
        </p>
      ) : null}

      {data ? (
        <>
          <section className="flex flex-col items-center gap-3">
            <div className="w-40 h-52 rounded-lg overflow-hidden bg-muted flex items-center justify-center">
              {data.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.imageUrl} alt="Current face" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs text-muted-foreground text-center px-2">Using the sample face</span>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadPhoto(f);
              }}
            />
            <Button onClick={() => fileRef.current?.click()} disabled={busy || !data.storage} className="w-full">
              Change face
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              Use a made-up, clearly adult person facing the camera, head and shoulders, mouth closed.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Voice</h2>
            {data.voiceSettings.map((vs) => (
              <label key={vs.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
                {vs.label}
                <div className="flex gap-2">
                  <select
                    value={data.voices[vs.key] ?? ""}
                    onChange={(e) => void saveVoice(vs.key, e.target.value)}
                    disabled={busy || !data.storage}
                    className="w-full min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-base text-foreground"
                  >
                    {vs.groups.map((g) => (
                      <optgroup key={g.group} label={g.group}>
                        {g.options.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {previewUrl(vs.key, data.voices[vs.key] ?? "") ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => playPreview(vs.key, data.voices[vs.key] ?? "")}
                      aria-label="Play sample"
                    >
                      ▶
                    </Button>
                  ) : null}
                </div>
              </label>
            ))}
            <p className="text-xs text-muted-foreground">
              Picking a voice plays a sample (tap ▶ to hear it again). GPT-Live voices can&apos;t be sampled outside a call. GPT-Live and Grok Voice only use their own voices; the text models can use any voice in the big list.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <label htmlFor="persona" className="text-sm font-medium">
              Personality
            </label>
            <textarea
              id="persona"
              value={persona}
              onChange={(e) => setPersona(e.target.value)}
              maxLength={data.maxPersonaChars}
              rows={14}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <Button onClick={() => void savePersona()} disabled={busy || !data.storage} className="flex-1">
                Save personality
              </Button>
              <Button
                variant="outline"
                onClick={() => void savePersona(true)}
                disabled={busy || !data.storage}
              >
                Reset
              </Button>
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <label htmlFor="memory" className="text-sm font-medium">
              What she remembers about you
            </label>
            <p className="text-xs text-muted-foreground">
              Updated automatically after each call. You can edit or clear it.
            </p>
            <textarea
              id="memory"
              value={memory}
              onChange={(e) => setMemory(e.target.value)}
              maxLength={data.maxMemoryChars}
              rows={8}
              placeholder="Nothing yet. She'll start remembering after your next call."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <Button onClick={() => void saveMemory(memory)} disabled={busy || !data.storage} className="flex-1">
                Save memory
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (window.confirm("Erase everything she remembers about you?")) void saveMemory("");
                }}
                disabled={busy || !data.storage}
              >
                Forget all
              </Button>
            </div>
          </section>
        </>
      ) : null}

      {status ? <p className="text-sm text-green-500">{status}</p> : null}
      {error ? <p className="text-sm text-red-500">{error}</p> : null}
    </div>
  );
}
