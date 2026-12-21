"""크루즈알리미 내레이션 — 대표 본인 목소리(제로샷 복제, Fun-CosyVoice3, 로컬 GPU)
사용(CosyVoice 의 .venv 파이썬으로):
  python voice.py <에피소드 폴더> <대표 녹음 wav(16kHz 모노, 30초 이하)> <녹음 대본 txt>
에피소드 폴더의 vo-script.json(장면 id → 문장)을 읽어 assets/vo/<id>.wav 를 만든다.
CRUISE_VO_GROUPS(JSON, 예: [["b1","b2","b3"],...])가 있으면 묶음마다 한 번에 합성하고 줄 사이 쉼에서 잘라 줄별 wav 로 둔다.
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
SPEED = float(os.environ.get("CRUISE_VO_SPEED") or 1.0)  # 12-19 목소리 견본 폴더의 voice.json {"speed"} 를 make.mjs 가 넣어 줌(알리미 목소리는 조금 빠르게)
import torch  # noqa: E402
import torchaudio  # noqa: E402

if os.environ.get("CRUISE_CPU_THREADS"):
    torch.set_num_threads(int(os.environ["CRUISE_CPU_THREADS"]))
from cosyvoice.cli.cosyvoice import AutoModel  # noqa: E402

# 12-19 대장 결정: 알리미 목소리는 복제 없이 CosyVoice-300M-SFT 의 한국어 여성 고정 화자(韩语女). CRUISE_VO_SFT=화자 이름이면 이 방식.
SFT = os.environ.get("CRUISE_VO_SFT") or ""
# 12-21 대표 "반값노트 tts가 더 좋다": 같은 Fun-CosyVoice3 를 inference_instruct2(연기 지시문 + 참조 wav)로 부른다.
# CRUISE_VO_INSTRUCT=지시문(끝에 <|endofprompt|> 자동)이면 이 방식. 참조 wav 는 대표 본인 녹음만.
INSTRUCT = os.environ.get("CRUISE_VO_INSTRUCT") or ""


def synth(model, text, prompt, prompt_wav):
    if SFT:
        return model.inference_sft(text, SFT, stream=False, speed=SPEED)
    if INSTRUCT:
        ins = INSTRUCT if INSTRUCT.endswith("<|endofprompt|>") else INSTRUCT + "<|endofprompt|>"
        return model.inference_instruct2(text, ins, prompt_wav, stream=False, speed=SPEED, text_frontend=True)
    return model.inference_zero_shot(text, prompt, prompt_wav, stream=False, speed=SPEED)


def save_wav(path, wav, sr):
    # 러너(ubuntu, torch 2.3.1 CPU)에서 torchaudio.save 가 시스템 libsox 와 맞지 않아 SIGSEGV 로 죽었다(2026-12-09) → soundfile 로 쓴다
    try:
        import soundfile as sf
        sf.write(path, wav.squeeze(0).cpu().numpy(), sr, subtype="PCM_16")
    except ImportError:
        torchaudio.save(path, wav, sr)


# ── 묶음 합성(2026-12-09 대표 선택 A안): 2~3줄을 한 번에 합성해 억양을 잇고, 줄 사이 쉼에서 다시 자른다 ──
def split_points(wav, sr, weights):
    """묶음 wav 를 len(weights) 줄로 나눌 자리(샘플 번호)를 고른다.
    쉼(-40dB 아래 0.12초 이상) 후보 중에서, 글자 수 비율로 짐작한 줄 경계에 가까운 쉼을 순서대로 고른다(동적 계획)."""
    import numpy as np
    x = wav.squeeze(0).cpu().numpy()
    hop = int(sr * 0.01)
    n = len(x) // hop
    if n < 2 or len(weights) < 2:
        return []
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n)])
    db = 20 * np.log10(e / (e.max() + 1e-12))
    quiet = db < -40
    sil = []  # (시작, 끝) 프레임
    i = 0
    while i < n:
        if quiet[i]:
            j = i
            while j < n and quiet[j]:
                j += 1
            if j - i >= 12 and i > 0 and j < n:
                sil.append((i, j))
            i = j
        else:
            i += 1
    total = sum(weights)
    want = []
    acc = 0
    for w in weights[:-1]:
        acc += w
        want.append(acc / total * n)
    k = len(want)
    if len(sil) < k:
        return None
    mids = [(a + b) / 2 for a, b in sil]
    lens = [b - a for a, b in sil]
    # cost[i][j]: 경계 i 를 쉼 j 에 둘 때의 비용(거리 − 쉼 길이 보너스), 쉼은 순서대로
    INF = float("inf")
    cost = [[INF] * len(sil) for _ in range(k)]
    back = [[-1] * len(sil) for _ in range(k)]
    for j in range(len(sil)):
        cost[0][j] = abs(mids[j] - want[0]) - 0.5 * lens[j]
    for i2 in range(1, k):
        for j in range(len(sil)):
            best, bj = INF, -1
            for jj in range(j):
                if cost[i2 - 1][jj] < best:
                    best, bj = cost[i2 - 1][jj], jj
            if bj >= 0:
                cost[i2][j] = best + abs(mids[j] - want[i2]) - 0.5 * lens[j]
                back[i2][j] = bj
    j = min(range(len(sil)), key=lambda q: cost[k - 1][q])
    if cost[k - 1][j] == INF:
        return None
    picks = [j]
    for i2 in range(k - 1, 0, -1):
        j = back[i2][j]
        picks.append(j)
    picks.reverse()
    return [int(mids[p] * hop) for p in picks]


def main_groups(model, script, prompt, prompt_wav, out, groups, only):
    import torch as _t
    for g in groups:
        if only and not any(sid in only for sid in g):
            continue
        text = " ".join(script[sid] for sid in g)
        t1 = time.time()
        wav = _t.cat([j["tts_speech"] for j in synth(model, text, prompt, prompt_wav)], dim=1)
        sr = model.sample_rate
        save_wav(os.path.join(out, "_" + "+".join(g) + ".wav"), wav, sr)
        cuts = split_points(wav, sr, [len(script[sid].replace(" ", "")) for sid in g]) if len(g) > 1 else []
        if cuts is None:
            print("split_fail", "+".join(g), flush=True)
            cuts = []
            # 자를 자리를 못 찾으면 줄마다 따로 합성한다
            for sid in g:
                w = _t.cat([j["tts_speech"] for j in synth(model, script[sid], prompt, prompt_wav)], dim=1)
                save_wav(os.path.join(out, f"{sid}.wav"), w, sr)
            continue
        edges = [0] + cuts + [wav.shape[1]]
        for k, sid in enumerate(g):
            seg = wav[:, edges[k]:edges[k + 1]]
            save_wav(os.path.join(out, f"{sid}.wav"), seg, sr)
            print(sid, round(seg.shape[1] / sr, 2), "s", script[sid], flush=True)
        print("group", "+".join(g), round(wav.shape[1] / sr, 2), "s", "gen_s", round(time.time() - t1, 1), "cuts_s", [round(c / sr, 2) for c in cuts], flush=True)


def main():
    ep, prompt_wav, prompt_txt = sys.argv[1], sys.argv[2], sys.argv[3]
    only = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
    with open(os.path.join(ep, "vo-script.json"), encoding="utf-8") as f:
        script = json.load(f)
    ptext = ""
    if not SFT:
        with open(prompt_txt, encoding="utf-8") as f:
            ptext = f.read().strip()
    t0 = time.time()
    model = AutoModel(model_dir=os.path.join(COSY, "pretrained_models", "CosyVoice-300M-SFT" if SFT else "Fun-CosyVoice3-0.5B"))
    out = os.path.join(ep, "assets", "vo")
    os.makedirs(out, exist_ok=True)
    print("model_load_s", round(time.time() - t0, 1), flush=True)
    prompt = "You are a helpful assistant.<|endofprompt|>" + ptext
    if os.environ.get("CRUISE_VO_GROUPS"):
        main_groups(model, script, prompt, prompt_wav, out, json.loads(os.environ["CRUISE_VO_GROUPS"]), only)
        return
    for sid, text in script.items():
        if only and sid not in only:
            continue
        t1 = time.time()
        chunks = [j["tts_speech"] for j in synth(model, text, prompt, prompt_wav)]
        wav = torch.cat(chunks, dim=1)
        save_wav(os.path.join(out, f"{sid}.wav"), wav, model.sample_rate)
        print(sid, round(wav.shape[1] / model.sample_rate, 2), "s", "gen_s", round(time.time() - t1, 1), text, flush=True)


if __name__ == "__main__":
    main()
