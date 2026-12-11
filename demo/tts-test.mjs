import { KokoroTTS } from "kokoro-js";
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
console.log(Object.keys(tts.voices).join(" "));
for (const v of ["af_heart", "af_bella", "am_michael", "bf_emma"]) {
  const audio = await tts.generate("This is DualPay. One invoice that a person can pay in a browser, and an AI agent can pay over HTTP.", { voice: v });
  audio.save(`build/test_${v}.wav`);
}
