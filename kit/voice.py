"""크루즈알리미 내레이션 — 대표 본인 목소리(제로샷 복제, Fun-CosyVoice3, 로컬 GPU)
사용(CosyVoice 의 .venv 파이썬으로):
  python voice.py <에피소드 폴더> <대표 녹음 wav(16kHz 모노, 30초 이하)> <녹음 대본 txt>
에피소드 폴더의 vo-script.json(장면 id → 문장)을 읽어 assets/vo/<id>.wav 를 만든다.
목소리 복제는 대표 본인 목소리에만 쓴다.
"""
import json
import os
import sys

# 러너(리눅스)에서는 COSY_DIR 로 설치 위치를, CRUISE_CPU_THREADS 로 CPU 스레드 수를 준다(2026-12-05 클라우드 이전 준비)
COSY = os.environ.get("COSY_DIR") or sys.exit("COSY_DIR 이 없어요(make.mjs 가 local-paths.json 에서 넣어 줌)")
sys.path.insert(0, COSY)
sys.path.insert(0, os.path.join(COSY, "third_party", "Matcha-TTS"))

import time  # noqa: E402
import torch  # noqa: E402
import torchaudio  # noqa: E402

if os.environ.get("CRUISE_CPU_THREADS"):
    torch.set_num_threads(int(os.environ["CRUISE_CPU_THREADS"]))
from cosyvoice.cli.cosyvoice import AutoModel  # noqa: E402


def save_wav(path, wav, sr):
    # 러너(ubuntu, torch 2.3.1 CPU)에서 torchaudio.save 가 시스템 libsox 와 맞지 않아 SIGSEGV 로 죽었다(2026-12-09) → soundfile 로 쓴다
    try:
        import soundfile as sf
        sf.write(path, wav.squeeze(0).cpu().numpy(), sr, subtype="PCM_16")
    except ImportError:
        torchaudio.save(path, wav, sr)


def main():
    ep, prompt_wav, prompt_txt = sys.argv[1], sys.argv[2], sys.argv[3]
    only = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
    with open(os.path.join(ep, "vo-script.json"), encoding="utf-8") as f:
        script = json.load(f)
    with open(prompt_txt, encoding="utf-8") as f:
        ptext = f.read().strip()
    t0 = time.time()
    model = AutoModel(model_dir=os.path.join(COSY, "pretrained_models", "Fun-CosyVoice3-0.5B"))
    out = os.path.join(ep, "assets", "vo")
    os.makedirs(out, exist_ok=True)
    print("model_load_s", round(time.time() - t0, 1), flush=True)
    prompt = "You are a helpful assistant.<|endofprompt|>" + ptext
    for sid, text in script.items():
        if only and sid not in only:
            continue
        t1 = time.time()
        chunks = [j["tts_speech"] for j in model.inference_zero_shot(text, prompt, prompt_wav, stream=False)]
        wav = torch.cat(chunks, dim=1)
        save_wav(os.path.join(out, f"{sid}.wav"), wav, model.sample_rate)
        print(sid, round(wav.shape[1] / model.sample_rate, 2), "s", "gen_s", round(time.time() - t1, 1), text, flush=True)


if __name__ == "__main__":
    main()
