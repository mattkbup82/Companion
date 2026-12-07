// Voice choices per model. Venice uses Grok's text-to-speech voices.
export type VoiceOption = { id: string; label: string };

const GROK_VOICES: VoiceOption[] = [
  { id: "eve", label: "Eve (female, energetic, upbeat)" },
  { id: "ara", label: "Ara (female, warm, friendly)" },
  { id: "sal", label: "Sal (neutral, smooth)" },
  { id: "rex", label: "Rex (male, confident)" },
  { id: "leo", label: "Leo (male, authoritative)" },
  { id: "aurora", label: "Aurora (newer voice)" },
  { id: "luna", label: "Luna (newer voice)" },
  { id: "liora", label: "Liora (newer voice, calm)" },
  { id: "carina", label: "Carina (newer voice)" },
  { id: "celeste", label: "Celeste (newer voice)" },
];

export const VOICE_OPTIONS: Record<string, VoiceOption[]> = {
  "gpt-live": [
    { id: "marin", label: "Marin (default)" },
    { id: "gleam", label: "Gleam (North American)" },
    { id: "meridian", label: "Meridian (North American)" },
    { id: "delta", label: "Delta (Southern U.S.)" },
    { id: "cinder", label: "Cinder (Southern U.S.)" },
    { id: "vesper", label: "Vesper (British)" },
    { id: "willow", label: "Willow (Irish)" },
    { id: "stone", label: "Stone (Irish)" },
    { id: "quartz", label: "Quartz (Australian)" },
    { id: "ripple", label: "Ripple (Australian)" },
    { id: "beacon", label: "Beacon (Filipino)" },
  ],
  grok: GROK_VOICES,
  venice: GROK_VOICES,
};

export const DEFAULT_VOICES: Record<string, string> = {
  "gpt-live": "marin",
  grok: "eve",
  venice: "ara",
};

export function validVoice(model: string, voice: unknown): voice is string {
  return typeof voice === "string" && (VOICE_OPTIONS[model] ?? []).some((v) => v.id === voice);
}
