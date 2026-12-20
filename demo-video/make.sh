#!/usr/bin/env bash
# Builds hawa-check-demo.mp4.
#   ./make.sh            render video + audio and mux (uses the existing site recording)
#   ./make.sh --record   re-record the site first (needs `npm run dev` on :3123 in ../hawa-check)
#   ./make.sh --audio    only redo audio + mux (e.g. after adding the music file)
# Music: drop the track at assets/pump_it.mp3 (or .m4a/.wav). MUSIC_START=seconds into the track to begin from.
set -euo pipefail
cd "$(dirname "$0")"

DURATION=35
T_DROP=8.9
MUSIC_START=${MUSIC_START:-0}
MUSIC_VOL=${MUSIC_VOL:-0.85}

[[ "${1:-}" == "--record" ]] && node record-site.mjs build/site
[[ "${1:-}" != "--audio" ]] && node render.mjs
python3 audio.py "$DURATION"

MUSIC=$(ls assets/pump_it.* 2>/dev/null | head -1 || true)
if [[ -n "$MUSIC" ]]; then
  echo "music: $MUSIC from ${MUSIC_START}s, dropping in at ${T_DROP}s"
  ffmpeg -v error -y -i build/video.mp4 -i build/sfx.wav -ss "$MUSIC_START" -i "$MUSIC" -filter_complex "
    [2:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.05,adelay=$(awk "BEGIN{print int($T_DROP*1000)}")|$(awk "BEGIN{print int($T_DROP*1000)}"),
         volume='if(between(t,25.5,31),0.55,1)*$MUSIC_VOL':eval=frame,afade=t=out:st=$((DURATION-2)):d=2[m];
    [1:a][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]" \
    -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 256k -t "$DURATION" -movflags +faststart hawa-check-demo.mp4
else
  echo "no assets/pump_it.* found: building with sound effects only"
  ffmpeg -v error -y -i build/video.mp4 -i build/sfx.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -t "$DURATION" -movflags +faststart hawa-check-demo.mp4
fi
echo "wrote $(pwd)/hawa-check-demo.mp4"
