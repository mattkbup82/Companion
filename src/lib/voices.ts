import { isTextModel } from "@/lib/models";
import voiceList from "@/lib/voice-list.json";

export type VoiceOption = { id: string; label: string };
export type VoiceGroup = { group: string; options: VoiceOption[] };

// The voice lists live in voice-list.json so the preview recorder can read them too.
export const TTS_VOICE_GROUPS: VoiceGroup[] = voiceList.ttsGroups;

// What the Settings screen shows. "text" = one voice shared by all text models.
export const VOICE_SETTINGS: { key: string; label: string; groups: VoiceGroup[] }[] = [
  { key: "gpt-live", label: "GPT-Live voice", groups: [{ group: "GPT-Live voices", options: voiceList.gptLive }] },
  { key: "grok", label: "Grok Voice voice", groups: [{ group: "Grok voices", options: voiceList.grokVoice }] },
  { key: "text", label: "Voice for all text models (Grok 4.20, DeepSeek, Kimi, Venice)", groups: TTS_VOICE_GROUPS },
];

export const DEFAULT_VOICES: Record<string, string> = {
  "gpt-live": "marin",
  grok: "eve",
  text: "xai/tts-1:ara",
};

export function validVoice(key: string, voice: unknown): voice is string {
  const setting = VOICE_SETTINGS.find((s) => s.key === key);
  return (
    typeof voice === "string" &&
    !!setting &&
    setting.groups.some((g) => g.options.some((o) => o.id === voice))
  );
}

/** Which voice setting a model uses. */
export function voiceKeyFor(model: string): string {
  return isTextModel(model) ? "text" : model;
}

/** URL of the recorded sample for a voice, or null if there's no way to preview it. */
export function previewUrl(key: string, voice: string): string | null {
  let id: string;
  if (key === "text") id = voice;
  else if (key === "grok") id = `xai/tts-1:${voice}`; // Grok Voice uses the same voices as Grok's TTS
  else return null; // GPT-Live voices can't be recorded outside a call
  const name = id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `/voice-previews/${name}.mp3`;
}
