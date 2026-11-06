import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { saveAsset } from "./assets";

/**
 * AI voices for block narration, through any OpenAI-compatible text-to-speech
 * endpoint (OpenAI, or a self-hosted Kokoro / Piper / LocalAI server). Optional:
 * set TTS_BASE_URL (e.g. https://api.openai.com/v1) and, if it needs one,
 * TTS_API_KEY in the server's .env. TTS_MODEL and TTS_VOICES (comma-separated)
 * pick the model and the voices offered.
 */
const BASE = (process.env.TTS_BASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.TTS_API_KEY ?? "";
const MODEL = process.env.TTS_MODEL || "tts-1";
const VOICES = (process.env.TTS_VOICES || "alloy,ash,coral,echo,fable,nova,onyx,sage,shimmer")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean)
  .slice(0, 40);
export const TTS_MAX_CHARS = 4000;

export function ttsConfig(): { enabled: boolean; voices: string[] } {
  return { enabled: !!BASE, voices: BASE ? VOICES : [] };
}

/** Speak `text` with `voice`, store the MP3 as an asset, and return its URL. */
export async function synthesize(userId: string, text: string, voice: string): Promise<{ src: string; voice: string }> {
  if (!BASE) throw new Error("No text-to-speech service is connected.");
  const input = text.trim();
  if (!input) throw new Error("There's no text to read.");
  if (input.length > TTS_MAX_CHARS) throw new Error(`Narration text is limited to ${TTS_MAX_CHARS.toLocaleString()} characters.`);
  const v = VOICES.includes(voice) ? voice : VOICES[0]!;
  const r = await fetch(`${BASE}/audio/speech`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(KEY && { authorization: `Bearer ${KEY}` }) },
    body: JSON.stringify({ model: MODEL, input, voice: v, response_format: "mp3" }),
    signal: AbortSignal.timeout(120_000),
  }).catch(() => null);
  if (!r?.ok) throw new Error(`The text-to-speech service didn't respond${r ? ` (HTTP ${r.status})` : ""}. Try again, or ask your administrator to check it.`);
  const data = Buffer.from(await r.arrayBuffer());
  if (data.byteLength < 64 || data.byteLength > 50 * 1024 * 1024) throw new Error("The text-to-speech service returned no audio.");
  const key = `${randomBytes(12).toString("hex")}.mp3`;
  await saveAsset(key, data);
  await prisma.asset.create({ data: { key, name: `narration-${v}.mp3`, mime: "audio/mpeg", bytes: data.byteLength, uploaderId: userId } });
  return { src: `/assets/${key}`, voice: v };
}
