// Voiceover with Kokoro (local neural TTS). Usage: node tts.mjs [voice]
import { KokoroTTS } from "kokoro-js";
import fs from "node:fs";
const voice = process.argv[2] || "af_heart";
// Spellings that steer pronunciation; the subtitles keep the written form.
const speak = (s) => s.replace(/tUSD8/g, "T U S D eight").replace(/x402/g, "x four oh two").replace(/\b402\b/g, "four oh two")
  .replace(/QDay/g, "Q-Day").replace(/Aevum/g, "Ay-vum").replace(/\bMCP\b/g, "M C P").replace(/\bSDK\b/g, "S D K").replace(/\bREST\b/g, "rest");
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
fs.mkdirSync("audio-kokoro", { recursive: true });
for (const [id, text] of JSON.parse(fs.readFileSync("narration.json", "utf8"))) {
  const audio = await tts.generate(speak(text), { voice, speed: 1.06 });
  audio.save(`audio-kokoro/${id}.wav`);
  console.log(id, (audio.audio.length / audio.sampling_rate).toFixed(2));
}
