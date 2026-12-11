// Mixes the v2 voiceover (one clip per scene, placed by timeline2.json) over the music bed, ducking the music under the voice.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const tl = JSON.parse(fs.readFileSync("timeline2.json", "utf8"));
const VOICE = process.env.VOICE || "af_heart";
const args = [], fl = [];
tl.scenes.forEach((s, i) => { args.push("-i", `audio2-${VOICE}/${s.id}.wav`); const ms = Math.round((s.start + tl.voOffset) * 1000);
  fl.push(`[${i}]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`); });
const n = tl.scenes.length;
args.push("-i", "build/music2.wav");
// voice: light compression and presence for a broadcast feel
fl.push(tl.scenes.map((_, i) => `[v${i}]`).join("") + `amix=inputs=${n}:normalize=0,highpass=f=80,acompressor=threshold=0.1:ratio=3:attack=5:release=120:makeup=2,equalizer=f=3200:t=q:w=1:g=2.5,equalizer=f=180:t=q:w=1:g=1.5,aecho=0.8:0.5:28:0.06,loudnorm=I=-16:TP=-1.5:LRA=9,apad=whole_dur=${tl.total}[vo]`);
fl.push(`[vo]asplit[vo1][vo2]`, `[${n}]aformat=channel_layouts=stereo,volume=0.55[mus]`,
  `[mus][vo2]sidechaincompress=threshold=0.025:ratio=5:attack=30:release=450[duck]`,
  `[vo1][duck]amix=inputs=2:normalize=0,alimiter=limit=0.95,atrim=0:${tl.total}[out]`);
execFileSync("ffmpeg", ["-v", "error", "-y", ...args, "-filter_complex", fl.join(";"), "-map", "[out]", "-c:a", "pcm_s16le", "build/audio2.wav"], { stdio: "inherit" });
console.log("build/audio2.wav");
