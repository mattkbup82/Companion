import { isTextModel } from "@/lib/models";

export type VoiceOption = { id: string; label: string };
export type VoiceGroup = { group: string; options: VoiceOption[] };

// Voices built into the speech-to-speech models.
const GPT_LIVE_VOICES: VoiceOption[] = [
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
];

const GROK_BASE: [string, string][] = [
  ["eve", "Eve (female, energetic, upbeat)"],
  ["ara", "Ara (female, warm, friendly)"],
  ["sal", "Sal (neutral, smooth)"],
  ["rex", "Rex (male, confident)"],
  ["leo", "Leo (male, authoritative)"],
  ["aurora", "Aurora (newer)"],
  ["luna", "Luna (newer)"],
  ["liora", "Liora (newer, calm)"],
  ["carina", "Carina (newer)"],
  ["celeste", "Celeste (newer)"],
];

const GROK_VOICES: VoiceOption[] = GROK_BASE.map(([id, label]) => ({ id, label }));

// Text-to-speech voices for the text models: "<tts model>:<voice>".
const DEEPGRAM: [string, string][] = [
  ["thalia", "F, clear, confident, energetic"],
  ["andromeda", "F, casual, expressive"],
  ["aurora", "F, cheerful, energetic"],
  ["delia", "F, casual, friendly, breathy"],
  ["helena", "F, caring, natural, raspy"],
  ["juno", "F, natural, melodic, breathy"],
  ["luna", "F, friendly, natural"],
  ["phoebe", "F, energetic, warm, casual"],
  ["selene", "F, expressive, energetic"],
  ["ophelia", "F, expressive, enthusiastic"],
  ["iris", "F, cheerful, positive"],
  ["minerva", "F, positive, friendly"],
  ["cora", "F, smooth, melodic"],
  ["cordelia", "F, approachable, warm"],
  ["hera", "F, smooth, warm"],
  ["harmonia", "F, empathetic, calm"],
  ["vesta", "F, natural, patient"],
  ["asteria", "F, clear, confident"],
  ["athena", "F, calm, professional"],
  ["callista", "F, clear, energetic"],
  ["electra", "F, professional, engaging"],
  ["janus", "F, Southern, smooth"],
  ["amalthea", "F, Filipino, cheerful"],
  ["theia", "F, Australian, expressive"],
  ["pandora", "F, British, smooth, breathy"],
  ["apollo", "M, confident, casual"],
  ["arcas", "M, natural, smooth"],
  ["aries", "M, warm, energetic"],
  ["atlas", "M, enthusiastic, friendly"],
  ["hermes", "M, expressive, engaging"],
  ["jupiter", "M, expressive, baritone"],
  ["mars", "M, smooth, patient"],
  ["neptune", "M, professional, polite"],
  ["odysseus", "M, calm, smooth"],
  ["orion", "M, approachable, calm"],
  ["orpheus", "M, clear, confident"],
  ["pluto", "M, calm, baritone"],
  ["saturn", "M, confident, baritone"],
  ["zeus", "M, deep, smooth"],
  ["draco", "M, British, baritone"],
  ["hyperion", "M, Australian, warm"],
];

const INWORLD: [string, string][] = [
  ["Ashley", "F, warm, natural"],
  ["Julia", "F"],
  ["Sarah", "F"],
  ["Elizabeth", "F"],
  ["Deborah", "F, gentle, elegant"],
  ["Pixie", "F, playful"],
  ["Olivia", "F, British, upbeat"],
  ["Wendy", "F, British, posh"],
  ["Priya", "F, Indian accent"],
  ["Alex", "M, energetic"],
  ["Mark", "M"],
  ["Timothy", "M, lively, upbeat"],
  ["Edward", "M, fast-talking"],
  ["Dennis", "M, smooth, calm"],
  ["Theodore", "M"],
  ["Shaun", "M"],
  ["Craig", "M, older British"],
  ["Ronald", "M, British, gravelly"],
  ["Hades", "M, deep"],
];

const RIME: [string, string][] = [
  ["celeste", "F, chill Gen-Z"],
  ["luna", "F, chill but excitable"],
  ["astra", "F, upbeat, chipper"],
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const TTS_VOICE_GROUPS: VoiceGroup[] = [
  {
    group: "Grok voices",
    options: GROK_BASE.map(([id, label]) => ({ id: `xai/tts-1:${id}`, label })),
  },
  {
    group: "Deepgram voices",
    options: DEEPGRAM.map(([id, d]) => ({ id: `deepgram/aura-2:${id}`, label: `${cap(id)} (${d})` })),
  },
  {
    group: "Inworld voices",
    options: INWORLD.map(([id, d]) => ({ id: `inworld/inworld-tts-2:${id}`, label: `${id} (${d})` })),
  },
  {
    group: "Rime voices",
    options: RIME.map(([id, d]) => ({ id: `rime/coda:${id}`, label: `${cap(id)} (${d})` })),
  },
];

// What the Settings screen shows. "text" = one voice shared by all text models.
export const VOICE_SETTINGS: { key: string; label: string; groups: VoiceGroup[] }[] = [
  { key: "gpt-live", label: "GPT-Live voice", groups: [{ group: "GPT-Live voices", options: GPT_LIVE_VOICES }] },
  { key: "grok", label: "Grok Voice voice", groups: [{ group: "Grok voices", options: GROK_VOICES }] },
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
