// Synthesises the v2 music bed (build/music2.wav) to the scene timeline in timeline2.json:
// a warm pad on an Am-F-C-G loop, sub bass, a soft four-on-the-floor kick and hats once the hook is over,
// whooshes into each scene and an impact on each cut. Drums drop out for the "limits" scene and the outro.
import fs from "node:fs";
const tl = JSON.parse(fs.readFileSync(new URL("./timeline2.json", import.meta.url), "utf8"));
const SR = 44100, T = tl.total, N = Math.ceil(T * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const BPM = 100, BEAT = 60 / BPM, BAR = BEAT * 4;
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const scene = (id) => tl.scenes.find((s) => s.id === id);
const hookEnd = scene("hook").start + scene("hook").dur;
const lim = scene("limits"), outro = scene("outro");
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// drum gate: 0 in hook (builds), 1 after; drops in limits and outro
const drums = (t) => {
  if (t < hookEnd) return 0;
  if (t >= lim.start && t < lim.start + lim.dur) return 0;
  if (t >= outro.start) return 0;
  return 1;
};

// pad + bass
const phase = new Float64Array(16);
let lp1 = 0, lp2 = 0, bl = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const ci = Math.floor(t / (BAR * 2)) % 4, ch = CHORDS[ci];
  const inChord = (t % (BAR * 2)) / (BAR * 2);
  const env = Math.min(1, inChord * 6) * (1 - Math.max(0, inChord - 0.94) / 0.06 * 0.5);
  let v = 0, k = 0;
  for (const n of ch) for (const det of [-0.08, 0.08]) {
    const f = midi(n + det / 1) * (1 + det * 0.004);
    phase[k] = (phase[k] + f / SR) % 1; v += (phase[k] * 2 - 1) * 0.5 + Math.sin(phase[k] * 2 * Math.PI) * 0.5; k++;
  }
  // open the filter as the video builds
  const open = 0.025 + 0.05 * Math.min(1, t / 20) + 0.02 * Math.sin(t * 0.35);
  lp1 += open * (v - lp1); lp2 += open * (lp1 - lp2);
  const pad = lp2 * 0.05 * env;
  // bass: root an octave down, eighth-note pulse once drums are in
  const root = midi(ch[0] - 24);
  phase[15] = (phase[15] + root / SR) % 1;
  const eighth = (t % (BEAT / 2)) / (BEAT / 2);
  const bassEnv = drums(t) ? Math.exp(-eighth * 3.2) : 0.35;
  const b = Math.tanh(Math.sin(phase[15] * 2 * Math.PI) * 1.6) * 0.16 * bassEnv;
  bl += 0.2 * (b - bl);
  // kick sidechain pump
  const beatPos = (t % BEAT) / BEAT;
  const pump = drums(t) ? 0.55 + 0.45 * Math.min(1, beatPos * 3.5) : 1;
  L[i] += (pad * (1 + 0.15 * Math.sin(t * 0.7)) + bl) * pump;
  R[i] += (pad * (1 - 0.15 * Math.sin(t * 0.7)) + bl) * pump;
}

const add = (t0, len, fn) => { const a = Math.floor(t0 * SR); for (let j = 0; j < len * SR && a + j < N; j++) { if (a + j < 0) continue; const [l, r] = fn(j / SR); L[a + j] += l; R[a + j] += r; } };
// kick + hats
for (let t = 0; t < T; t += BEAT / 2) {
  const onBeat = Math.abs((t / BEAT) - Math.round(t / BEAT)) < 1e-6;
  if (!drums(t)) continue;
  if (onBeat) { let ph = 0; add(t, 0.35, (x) => { const f = 45 + 95 * Math.exp(-x * 30); ph += f / SR; const v = Math.sin(ph * 2 * Math.PI) * Math.exp(-x * 9) * 0.42; return [v, v]; }); }
  else { let hp = 0, prev = 0; add(t, 0.06, (x) => { const n = rnd(); hp = n - prev; prev = n; const v = hp * Math.exp(-x * 70) * 0.05; return [v * 0.8, v]; }); }
}
// whoosh into each scene, impact on each cut
for (const s of tl.scenes) {
  if (s.start > 0.5) {
    let lp = 0; add(s.start - 0.9, 0.95, (x) => { const p = x / 0.95; lp += (0.02 + 0.3 * p) * (rnd() - lp); const v = lp * p * p * 0.22; return [v, v * 0.9]; });
  }
  let ph = 0; add(s.start, 1.4, (x) => { ph += (38 + 40 * Math.exp(-x * 8)) / SR; const v = Math.sin(ph * 2 * Math.PI) * Math.exp(-x * 3.2) * 0.32 + rnd() * Math.exp(-x * 25) * 0.05; return [v, v]; });
}
// fade in / out
for (let i = 0; i < N; i++) { const t = i / SR; const g = Math.min(1, t / 1.5) * Math.min(1, (T - t) / 3); L[i] *= g; R[i] *= g; }
// normalise and write 16-bit stereo WAV
let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round((L[i] / peak) * 0.89 * 32767), 44 + i * 4); buf.writeInt16LE(Math.round((R[i] / peak) * 0.89 * 32767), 46 + i * 4); }
fs.mkdirSync(new URL("./build/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("./build/music2.wav", import.meta.url), buf);
console.log("music2.wav", T.toFixed(1), "s");
