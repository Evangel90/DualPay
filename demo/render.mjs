// Usage: node render.mjs stills t1 t2 ...   |   node render.mjs video [fps]
import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const DIR = path.dirname(new URL(import.meta.url).pathname);
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

// captions from narration.txt, timed by each clip's length, split into short phrases
const display = (s) => s.replace(/A\.I\./g, "AI").replace(/H\.T\.T\.P\./g, "HTTP").replace(/A\.P\.I\./g, "API").replace(/U\.R\.L\./g, "URL")
  .replace(/Q Day/g, "QDay").replace(/t\.U\.S\.D\. 8/g, "tUSD8").replace(/M\.C\.P\./g, "MCP").replace(/S\.D\.K\./g, "SDK")
  .replace(/four-oh-two/g, "402").replace(/picks, Pay/g, "picks Pay").replace(/tUSD8, at/g, "tUSD8 at").replace(/humans, and/g, "humans and").replace(/Google, or/g, "Google or");
function captions() {
  const out = {};
  for (const [id, text] of JSON.parse(fs.readFileSync(path.join(DIR, "narration.json"), "utf8"))) {
    const dur = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(DIR, "audio-kokoro", id + ".wav")]).toString();
    // split into phrases at sentence ends, then at commas when long
    const parts = [];
    for (const sent of text.match(/[^.!?]+[.!?]+/g) || [text]) {
      const s = sent.trim();
      if (s.length <= 80) { parts.push(s); continue; }
      let cur = "";
      for (const w of s.split(/(?<=,)\s+/)) { if ((cur + " " + w).trim().length > 80 && cur) { parts.push(cur.trim()); cur = w; } else cur = (cur + " " + w).trim(); }
      if (cur) parts.push(cur);
    }
    const weights = parts.map((p) => p.length + 12);
    const tot = weights.reduce((a, b) => a + b, 0);
    let t = 0;
    out[id] = parts.map((p, i) => { const d = (dur * weights[i]) / tot; const c = { t, end: t + d, text: p }; t += d; return c; });
  }
  return out;
}

const [, , mode = "stills", ...rest] = process.argv;
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto("file://" + path.join(DIR, "index.html"));
await page.waitForFunction(() => window.READY);
await page.evaluate((c) => window.setCaptions(c), captions());
const tl = await page.evaluate(() => window.TIMELINE);
fs.writeFileSync(path.join(DIR, "timeline.json"), JSON.stringify(tl, null, 2));

if (mode === "stills") {
  fs.mkdirSync(path.join(DIR, "stills"), { recursive: true });
  for (const t of rest.map(Number)) {
    await page.evaluate((t) => window.seek(t), t);
    await page.screenshot({ path: path.join(DIR, "stills", `t${String(t).padStart(6, "0")}.jpg`), type: "jpeg", quality: 80 });
  }
} else {
  const fps = +(rest[0] || 30);
  const frames = Math.round(tl.total * fps);
  const ff = spawn("ffmpeg", ["-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", path.join(DIR, "build", "video-only.mp4")], { stdio: ["pipe", "ignore", "inherit"] });
  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.seek(t), i / fps);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % 300 === 0) console.log(`frame ${i}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
}
await browser.close();
