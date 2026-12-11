// Voiceover for the v2 demo with Kokoro (local neural TTS). Usage: node tts2.mjs [voice] [speed]
import { KokoroTTS } from "kokoro-js";
import fs from "node:fs";
const voice = process.argv[2] || "af_heart", speed = +(process.argv[3] || 1.0);
// Spellings that steer pronunciation; the captions keep the written form.
const speak = (s) => s
  .replace(/npm install @dual-pay\/sdk/g, "N P M install, dual pay slash S D K,")
  .replace(/npx @dual-pay\/mcp/g, "N P X, dual pay slash M C P,")
  .replace(/\bnpm\b/g, "N P M").replace(/tUSD8/g, "T U S D eight").replace(/x402/g, "x four oh two")
  .replace(/EIP-712/g, "E I P seven twelve").replace(/EIP-3009/g, "E I P thirty oh nine")
  .replace(/\b402\b/g, "four oh two").replace(/\b200 OK/g, "two hundred, OK")
  .replace(/QDay/g, "Q-Day").replace(/Aevum/g, "Ay-vum").replace(/\bMCP\b/g, "M C P").replace(/\bSDK\b/g, "S D K")
  .replace(/PayIntent/g, "pay intent").replace(/AgentWallet/g, "agent wallet").replace(/DualPay Router/g, "DualPay router").replace(/WooCommerce/g, "Woo Commerce");
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
const dir = `audio2-${voice}`; fs.mkdirSync(dir, { recursive: true });
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
for (const [id, text] of JSON.parse(fs.readFileSync("narration2.json", "utf8"))) {
  if (ONLY && !ONLY.includes(id)) continue;
  const audio = await tts.generate(speak(text), { voice, speed });
  audio.save(`${dir}/${id}.wav`);
  console.log(id, (audio.audio.length / audio.sampling_rate).toFixed(2));
}
