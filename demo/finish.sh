#!/bin/bash
set -e
cd "$(dirname "$0")"
ffmpeg -v error -y -i build/video-only.mp4 -i build/audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest DualPay-demo.mp4
ffprobe -v error -show_entries format=duration,size -of default=nw=1 DualPay-demo.mp4
