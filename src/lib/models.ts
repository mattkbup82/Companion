// Brains you can pick on the start screen.
// "realtime" models hear and speak in one step (most natural) and only use their own voices.
// "text" models are chained (ears -> brain -> voice) and can use any voice in TTS_VOICE_GROUPS.
export type ModelInfo = { id: string; label: string; kind: "realtime" | "text" };

export const MODEL_LIST: ModelInfo[] = [
  { id: "gpt-live", label: "GPT-Live (most natural)", kind: "realtime" },
  { id: "grok", label: "Grok Voice", kind: "realtime" },
  { id: "grok-text", label: "Grok 4.20 (text, any voice)", kind: "text" },
  { id: "deepseek", label: "DeepSeek V4.1 (text, any voice)", kind: "text" },
  { id: "kimi", label: "Kimi K2.6 (text, any voice)", kind: "text" },
  { id: "venice", label: "Venice Uncensored (not set up yet)", kind: "text" },
];

export const MODEL_IDS = MODEL_LIST.map((m) => m.id);

export function isTextModel(id: string): boolean {
  return MODEL_LIST.find((m) => m.id === id)?.kind === "text";
}
