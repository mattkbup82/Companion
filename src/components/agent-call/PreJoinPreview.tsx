"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { VideoCameraIcon } from "@heroicons/react/16/solid";
import { cn } from "@/lib/utils";

const PREVIEW_SIZE_PX = 250;

export const MODEL_OPTIONS = [
  { id: "gpt-live", label: "GPT-Live (most natural)" },
  { id: "grok", label: "Grok Voice" },
  { id: "venice", label: "Venice Uncensored (not set up yet)" },
] as const;

function load(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage unavailable; ignore
  }
}

/** Shown before a call: preview, password, model picker, "Start call". */
export function PreJoinPreview({
  placeholderVideo,
  onStartCall,
  onOpenSettings,
  error,
  busy,
  className,
}: {
  placeholderVideo: string | null;
  onStartCall: (opts: { password: string; model: string }) => void;
  onOpenSettings: (password: string) => void;
  error?: string | null;
  busy?: boolean;
  className?: string;
}) {
  const [password, setPassword] = useState("");
  const [model, setModel] = useState<string>("gpt-live");

  // Restore remembered values after mount (localStorage isn't available during prerender).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPassword(load("companion.password"));
    const m = load("companion.model");
    if (MODEL_OPTIONS.some((o) => o.id === m)) setModel(m);
  }, []);

  const start = () => {
    save("companion.password", password);
    save("companion.model", model);
    onStartCall({ password, model });
  };

  return (
    <div className={cn("flex flex-col items-center gap-4 w-full max-w-xs", className)}>
      <div
        className="rounded-full overflow-hidden bg-muted flex items-center justify-center"
        style={{ width: PREVIEW_SIZE_PX, height: PREVIEW_SIZE_PX }}
      >
        {placeholderVideo ? (
          <video
            src={placeholderVideo}
            className="w-full h-full object-cover"
            playsInline
            autoPlay
            loop
            muted
          />
        ) : (
          <span className="text-muted-foreground text-sm">No call</span>
        )}
      </div>

      <input
        type="password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-base"
        autoComplete="current-password"
      />

      <select
        value={model}
        onChange={(e) => setModel(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-base"
        aria-label="Model"
      >
        {MODEL_OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>

      {error ? <p className="text-sm text-red-500 text-center">{error}</p> : null}

      <Button onClick={start} disabled={busy || !password} size="default" className="gap-2 w-full">
        <VideoCameraIcon className="w-5 h-5" />
        {busy ? "Connecting..." : "Start call"}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        disabled={!password}
        onClick={() => {
          save("companion.password", password);
          onOpenSettings(password);
        }}
      >
        Settings (face and personality)
      </Button>
    </div>
  );
}
