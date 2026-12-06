"""받아 적기 — 만든 내레이션을 Whisper 로 다시 받아 적어 대본과 맞는지 보는 데 쓴다.
사용(CosyVoice 의 .venv 파이썬, GPU): python stt.py <모델 이름> <출력 json> <wav> [<wav> ...]
"""
import json
import os
import sys

import whisper


def main():
    model_name, out, wavs = sys.argv[1], sys.argv[2], sys.argv[3:]
    import torch
    model = whisper.load_model(model_name, device="cuda" if torch.cuda.device_count() > 0 else "cpu")
    # 고유명사(배·항구 이름) 목록을 미리 알려 주면 철자를 덜 틀린다. 문장 전체는 주지 않는다(대조가 무뎌지므로)
    prompt = os.environ.get("CRUISE_STT_PROMPT") or None
    res = {}
    for w in wavs:
        r = model.transcribe(w, language="ko", fp16=model.device.type == "cuda", temperature=0, condition_on_previous_text=False, initial_prompt=prompt)
        res[w] = r["text"].strip()
    with open(out, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
