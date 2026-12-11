#!/bin/bash
# v2 pipeline: node capture2.mjs (dev server on :3000) -> node tts2.mjs af_heart 1.0 -> node render2.mjs stills ... (writes timeline2.json)
#              -> node music2.mjs -> node audio2.mjs -> node render2.mjs video 30 -> ./finish2.sh
set -e
cd "$(dirname "$0")"
ffmpeg -v error -y -i build/video2-only.mp4 -i build/audio2.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest DualPay-demo.mp4
ffprobe -v error -show_entries format=duration,size -of default=nw=1 DualPay-demo.mp4
