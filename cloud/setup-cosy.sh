#!/usr/bin/env bash
# 러너(ubuntu, CPU)에 CosyVoice 깔기 — actions/cache 로 ~/cosy 를 보관하므로 캐시가 있으면 바로 끝난다.
# 이 PC 와 같은 판(커밋 074ca6d)·같은 모델(Fun-CosyVoice3-0.5B, ModelScope/HF 공개)을 쓴다.
# 사용: bash cloud/setup-cosy.sh <설치 폴더>   → <폴더>/CosyVoice, <폴더>/venv
# 시험 전 초안(러너에서 아직 안 돌려 봄). 저장소가 생기면 첫 실행으로 확인한다.
set -euo pipefail
DIR="${1:-$HOME/cosy}"
COMMIT=074ca6d
if [ -f "$DIR/.ok-$COMMIT" ]; then echo "CosyVoice 캐시 있음"; exit 0; fi
mkdir -p "$DIR"
sudo apt-get install -y -qq sox libsox-dev >/dev/null
if [ ! -d "$DIR/CosyVoice/.git" ]; then
  git clone -q --recursive https://github.com/FunAudioLLM/CosyVoice.git "$DIR/CosyVoice"
fi
git -C "$DIR/CosyVoice" checkout -q "$COMMIT" && git -C "$DIR/CosyVoice" submodule update -q --init --recursive
python3 -m venv "$DIR/venv"
PY="$DIR/venv/bin/python"
"$PY" -m pip install -q --upgrade pip
# CPU 판 torch 를 먼저(요구 목록의 CUDA 판을 피함), 그다음 나머지. 받아 적기 대조용 whisper 도 같은 venv 에
"$PY" -m pip install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu
grep -viE '^(torch|torchaudio|deepspeed|tensorrt|onnxruntime-gpu|--extra-index-url)' "$DIR/CosyVoice/requirements.txt" > "$DIR/req-cpu.txt"
"$PY" -m pip install -q -r "$DIR/req-cpu.txt" onnxruntime openai-whisper
"$PY" - <<EOF
from huggingface_hub import snapshot_download
snapshot_download("FunAudioLLM/Fun-CosyVoice3-0.5B-2512", local_dir="$DIR/CosyVoice/pretrained_models/Fun-CosyVoice3-0.5B")
import whisper; whisper.load_model("large-v3", device="cpu")
EOF
touch "$DIR/.ok-$COMMIT"
echo "CosyVoice 설치 끝: $DIR"
