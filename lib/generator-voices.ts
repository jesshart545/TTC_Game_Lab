/**
 * The generator voice catalog — ONE shared source for every surface that
 * offers a voice. The Workshop generator panel's Voice select and Jewel's
 * voice generation action both read this list, so the voices a creator can
 * pick by hand are exactly the voices they can ask Jewel for, by name or by
 * description ("the deep voice" is Roger — deep male). The generate-asset
 * route passes the chosen name straight to the voice provider, unchanged.
 *
 * The same module owns the voice TOOL registry below: which fal.ai voice
 * tools exist, which model each one calls, and how a generation request is
 * shaped for it. Preset tools speak with one of the catalog voices above;
 * the clone tool copies a real voice from a reference clip the creator
 * saved in their project. Jewel's action checker, the project-page
 * executor and the generate-asset route all read this one registry, so a
 * tool added here is offered everywhere at once — there is no second
 * voice source.
 */
export const GENERATOR_VOICES = [
  { name: "Aria", label: "Aria — warm female" },
  { name: "Sarah", label: "Sarah — clear female" },
  { name: "Charlotte", label: "Charlotte — soft female" },
  { name: "Alice", label: "Alice — bright female" },
  { name: "Jessica", label: "Jessica — friendly female" },
  { name: "Roger", label: "Roger — deep male" },
  { name: "George", label: "George — warm male" },
  { name: "Brian", label: "Brian — steady male" },
  { name: "Liam", label: "Liam — young male" },
  { name: "Bill", label: "Bill — older male" },
  { name: "Laura", label: "Laura — energetic female" },
  { name: "Rachel", label: "Rachel — calm female" },
  { name: "Matilda", label: "Matilda — narrator female" },
  { name: "Lily", label: "Lily — British female" },
  { name: "Charlie", label: "Charlie — Australian male" },
  { name: "Callum", label: "Callum — husky male" },
  { name: "River", label: "River — neutral" },
  { name: "Will", label: "Will — upbeat male" },
  { name: "Eric", label: "Eric — smooth male" },
  { name: "Chris", label: "Chris — casual male" },
  { name: "Daniel", label: "Daniel — authoritative male" },
  { name: "Adam", label: "Adam — narrator male" },
] as const;

export type GeneratorVoiceName = (typeof GENERATOR_VOICES)[number]["name"];

export const GENERATOR_VOICE_NAMES: readonly string[] = GENERATOR_VOICES.map(voice => voice.name);

export function isGeneratorVoice(value: unknown): value is GeneratorVoiceName {
  return typeof value === "string" && GENERATOR_VOICE_NAMES.includes(value);
}

/**
 * The fal.ai voice tools a generation can run on, behind the same FAL_KEY
 * and the same synchronous fal.run call the voice route has always made.
 * "preset" tools speak in one of the catalog voices above — the three
 * ElevenLabs endpoints share preset names and voice settings, so they
 * differ only in model. The "clone" tool (F5-TTS) takes no preset voice:
 * it copies the voice in a reference clip, given the clip's URL and the
 * exact words spoken in it, and says a new line in that voice.
 */
export type GeneratorVoiceTool = {
  id: string;
  label: string;
  kind: "preset" | "clone";
  model: string;
  provider: string;
};

export const GENERATOR_VOICE_TOOLS: readonly GeneratorVoiceTool[] = [
  { id: "eleven-v3", label: "ElevenLabs Eleven v3", kind: "preset", model: "fal-ai/elevenlabs/tts/eleven-v3", provider: "fal-elevenlabs" },
  { id: "eleven-turbo-v2.5", label: "ElevenLabs Turbo v2.5", kind: "preset", model: "fal-ai/elevenlabs/tts/turbo-v2.5", provider: "fal-elevenlabs" },
  { id: "eleven-v4", label: "ElevenLabs Eleven v4", kind: "preset", model: "fal-ai/elevenlabs/tts/eleven-v4", provider: "fal-elevenlabs" },
  { id: "f5-clone", label: "Cloned voice (F5)", kind: "clone", model: "fal-ai/f5-tts", provider: "fal-f5-tts" },
];

export const GENERATOR_VOICE_TOOL_IDS: readonly string[] = GENERATOR_VOICE_TOOLS.map(tool => tool.id);

export const DEFAULT_GENERATOR_VOICE_TOOL: GeneratorVoiceTool = GENERATOR_VOICE_TOOLS[0];

/** The tool a generation runs on; anything unrecognized is the default. */
export function generatorVoiceTool(value: unknown): GeneratorVoiceTool {
  return GENERATOR_VOICE_TOOLS.find(tool => tool.id === value) || DEFAULT_GENERATOR_VOICE_TOOL;
}

export function isGeneratorVoiceTool(value: unknown): boolean {
  return typeof value === "string" && GENERATOR_VOICE_TOOL_IDS.includes(value);
}

export type VoiceToolRequestInput = {
  text: string;
  voice?: string;
  stability?: number;
  referenceAudioUrl?: string;
  referenceText?: string;
};

/**
 * The fal request body for one voice generation on the given tool.
 * Preset tools keep the exact body the Eleven v3 route has always sent
 * (same defaults: Aria, stability 0.4). The clone tool returns null when
 * its reference clip URL or transcript is missing — cloning without both
 * is not a request fal can answer.
 */
export function buildVoiceToolRequest(tool: GeneratorVoiceTool, input: VoiceToolRequestInput): Record<string, unknown> | null {
  if (tool.kind === "clone") {
    const referenceAudioUrl = (input.referenceAudioUrl || "").trim();
    const referenceText = (input.referenceText || "").trim();
    if (!referenceAudioUrl || !referenceText) return null;
    return { gen_text: input.text, ref_audio_url: referenceAudioUrl, ref_text: referenceText, model_type: "F5-TTS" };
  }
  return {
    text: input.text,
    voice: input.voice || "Aria",
    stability: typeof input.stability === "number" ? input.stability : 0.4,
    language_code: "en",
    apply_text_normalization: "auto",
  };
}

/**
 * The finished audio URL in a fal voice response, whichever shape the
 * tool answers in: ElevenLabs nests it at audio.url, F5-TTS returns
 * audio_url (a string or an object with a url), some tools answer a
 * top-level url.
 */
export function voiceToolAudioUrl(payload: any): string {
  if (payload?.audio?.url) return String(payload.audio.url);
  const audioUrl = payload?.audio_url;
  if (typeof audioUrl === "string" && audioUrl) return audioUrl;
  if (audioUrl?.url) return String(audioUrl.url);
  if (payload?.url) return String(payload.url);
  return "";
}
