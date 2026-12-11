// Mixes the Kokoro voiceover (one clip per scene, placed by timeline.json) over the ducked music pad.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const tl = JSON.parse(fs.readFileSync("timeline.json", "utf8"));
const args = [], fl = [];
tl.scenes.forEach((s, i) => { args.push("-i", `audio-kokoro/${s.id}.wav`); const ms = Math.round((s.start + tl.voOffset) * 1000);
  fl.push(`[${i}]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`); });
const n = tl.scenes.length;
args.push("-i", "build/music/pad.wav");
fl.push(tl.scenes.map((_, i) => `[v${i}]`).join("") + `amix=inputs=${n}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${tl.total}[vo]`);
fl.push(`[vo]asplit[vo1][vo2]`, `[${n}]aformat=channel_layouts=stereo,volume=0.5[pad]`,
  `[pad][vo2]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=600[duck]`,
  `[vo1][duck]amix=inputs=2:normalize=0,atrim=0:${tl.total}[out]`);
execFileSync("ffmpeg", ["-v", "error", "-y", ...args, "-filter_complex", fl.join(";"), "-map", "[out]", "-c:a", "pcm_s16le", "build/audio.wav"], { stdio: "inherit" });
