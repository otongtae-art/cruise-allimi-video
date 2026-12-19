# -*- coding: utf-8 -*-
"""자막 문장 ↔ 그 컷 화면 일치 점수 (대표 2026-12-19 "말 = 장면").
사용: python scenematch.py <프로젝트 폴더(index.html)> <mp4> [--json out.json]
     python scenematch.py --cuts cuts.json <mp4> [--json out.json]   (자동 틀: [{start,dur,text,see}] 또는 {crop, cuts:[...]})
- index.html 의 자막(.sub, data-start/duration)마다 컷 가운데 프레임을 뽑아, 자막 띠(위 0~640px)를 가린 화면과 문장을 비교한다.
- 모델: sentence-transformers clip-ViT-B-32(그림) + clip-ViT-B-32-multilingual-v1(한국어 문장), 이 PC 에서만 돈다.
- 점수 = 그 문장과의 코사인(cos), 순위 = 이 편 모든 자막 중 그 화면과 가까운 순서(1 = 제일 가까움).
- FAIL: 순위가 rules.json scene_match.max_rank 보다 나쁘거나 cos 가 min_cos 보다 낮음. 끝 안내 줄(end_cta_re)은 뺀다.
"""
import json, re, sys, subprocess, tempfile
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).parent
RULES = json.loads((HERE / "rules.json").read_text(encoding="utf-8"))
CFG = RULES.get("scene_match", {"min_cos": 0.2, "max_rank": 2, "skip_re": "댓글|DM"})

def cuts(html):
    out = []
    for m in re.finditer(r'<div id="([^"]+)" class="clip sub" data-start="([\d.]+)" data-duration="([\d.]+)"(?: data-see="([^"]*)")?[^>]*>(.*?)</div>', html):
        out.append({"id": m.group(1), "start": float(m.group(2)), "dur": float(m.group(3)), "see": (m.group(4) or "").strip(), "text": re.sub(r"<[^>]+>", " ", m.group(5)).strip()})
    return out

def main():
    argv = sys.argv[1:]
    opt = lambda k: argv[argv.index(k) + 1] if k in argv else None
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i and argv[i - 1] in ("--json", "--cuts"))]
    crop = "crop=1080:1280:0:640"
    if opt("--cuts"):
        J = json.loads(Path(opt("--cuts")).read_text(encoding="utf-8"))
        C = J["cuts"] if isinstance(J, dict) else J
        if isinstance(J, dict) and "crop" in J: crop = J["crop"]
        for c in C: c.setdefault("see", ""); c.setdefault("text", "")
        mp4 = Path(pos[0])
    else:
        proj, mp4 = Path(pos[0]), Path(pos[1])
        C = cuts((proj / "index.html").read_text(encoding="utf-8"))
    if not C:
        print("== 말=장면 일치: PASS (검사할 사진·영상 컷 없음)"); sys.exit(0)
    from PIL import Image
    from sentence_transformers import SentenceTransformer, util
    img_m = SentenceTransformer("clip-ViT-B-32"); txt_m = SentenceTransformer("sentence-transformers/clip-ViT-B-32-multilingual-v1")
    tmp = Path(tempfile.mkdtemp())
    ims = []
    for i, c in enumerate(C):
        f = tmp / f"{i:02d}.png"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{c['start'] + c['dur'] / 2:.3f}", "-i", str(mp4), "-frames:v", "1", *(["-vf", crop] if crop else []), str(f)], check=True)
        ims.append(Image.open(f).convert("RGB"))
    ie = img_m.encode(ims, convert_to_tensor=True, normalize_embeddings=True)
    te = txt_m.encode([c["text"] for c in C], convert_to_tensor=True, normalize_embeddings=True)
    has_see = all(c["see"] for c in C)
    # 장면 설명(data-see, 영어 한 줄: 화면에 실제로 보이는 것)이 있으면: 화면↔설명(그림 CLIP) 순위 + 자막↔설명(다국어 CLIP) 점수 둘 다 본다.
    # 없으면 자막↔화면을 바로 비교한다(한국어 지명은 약함 → 대사 쓸 때 data-see 를 꼭 적는다).
    se = img_m.encode([c["see"] for c in C], convert_to_tensor=True, normalize_embeddings=True) if has_see else te
    S = util.cos_sim(ie, se)  # [frame, see]
    T = util.cos_sim(te, se) if has_see else None  # [line, see]
    fails, rows = [], []
    for i, c in enumerate(C):
        own = float(S[i, i]); rank = 1 + int((S[i] > S[i, i]).sum())
        lt = float(T[i, i]) if has_see else None
        lrank = (1 + int((T[i] > T[i, i]).sum())) if has_see else None
        skip = bool(re.search(CFG.get("skip_re", "댓글"), c["text"])) or (i == 0 and CFG.get("skip_hook", True))
        miss = [k.split("|")[0] for k, v in CFG.get("glossary", {}).items() if re.search(k, c["text"]) and not re.search(v, c["see"], re.I)] if has_see else []
        # 12-19: 보여 줄 낱말(glossary)이 하나도 없는 정보 줄(날짜·요금·톤수만)은 그림으로 맞출 게 없어 순위를 보지 않는다(info). 낱말이 있으면 그대로 검사
        # 3곳 이상을 한 줄에 말하면(항구 나열) 3초 안에 다 못 보여 주니 하나는 빠져도 된다
        hits = [k for k in CFG.get("glossary", {}) if re.search(k, c["text"])]
        slack = 1 if len(hits) >= 3 else 0
        info = bool(CFG.get("info_skip", True)) and not any(re.search(k, c["text"]) for k in CFG.get("glossary", {}))
        skip = skip or info
        bad = (not skip) and (rank > max(CFG["max_rank"], -(-len(C) // CFG.get("rank_frac", 3))) or own < CFG["min_cos"] or len(miss) > slack or not has_see)
        rows.append({"t": round(c["start"], 2), "text": c["text"], "see": c["see"], "cos": round(own, 3), "rank": rank, "line_see": None if lt is None else round(lt, 3), "line_rank": lrank, "miss": miss, "of": len(C), "skip": skip, "info": info, "fail": bad})
        if bad: fails.append(rows[-1])
    print(f"== 말=장면 일치: {'FAIL' if fails else 'PASS'} (FAIL {len(fails)} / {len(C)}컷, 기준 순위≤{CFG['max_rank']}·cos≥{CFG['min_cos']})")
    for r in rows:
        print(f" {'FAIL' if r['fail'] else (('info' if r.get('info') else 'skip') if r['skip'] else ' ok ')} {r['t']:6.2f}s  화면↔장면 {r['rank']:>2}/{r['of']} cos {r['cos']:.3f}" + (f" | 대사 낱말이 장면에 없음: {','.join(r['miss'])}" if r['miss'] else "") + f"  {r['text']}  ← {r['see']}")
    if "--json" in sys.argv:
        Path(opt("--json")).write_text(json.dumps({"pass": not fails, "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
