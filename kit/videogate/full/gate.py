# -*- coding: utf-8 -*-
"""영상 최종 검사(video-gate). 모든 영상은 이 검사를 통과해야 끝난 것으로 본다.

사용: python gate.py <프로젝트 폴더(index.html 있는 곳)> <렌더된 mp4> [--step 0.2]
통과하면 <mp4>.gate-pass.json 을 쓴다. 하나라도 FAIL 이면 쓰지 않고 종료 코드 1.
보고서: <프로젝트>/gate/report.json, 문제 장면 캡처: <프로젝트>/gate/*.png, 전체 시트: gate/sheet.jpg
"""
import json, os, re, subprocess, sys, hashlib, time
from pathlib import Path

HERE = Path(__file__).parent
RULES = json.loads((HERE / "rules.json").read_text(encoding="utf-8"))
W, H = 1080, 1920


def sh(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore")


def flatten(proj, hdir):
    """하위 합성(data-composition-src, 예: 크루즈 kit 편)을 한 페이지로 펼친다(2026-12-19 대장 허락: kit 편도 이 검사로 서명).
    장면마다 <template> 의 CSS·본문·스크립트를 넣고, 시각 t 에 그 장면만 보이게 하고 장면 시간표를 장면 안 시각으로 맞춘다.
    검사 항목·기준은 그대로이고 읽는 범위만 넓힌다. 하위 합성이 없으면 None(예전처럼 index.html 을 그대로 연다)."""
    index = (hdir / "index.html").read_text(encoding="utf-8")
    hosts = []
    for m in re.finditer(r'<div\b[^>]*data-composition-src="([^"]+)"[^>]*>', index):
        tag = m.group(0)
        g = lambda k: (re.search(k + r'="([^"]*)"', tag) or [None, None])[1]
        hosts.append({"id": g("id"), "src": m.group(1), "start": float(g("data-start") or 0), "dur": float(g("data-duration") or 0),
                      "z": int((re.search(r"z-index:\s*(\d+)", tag) or [0, 0])[1])})
    if not hosts:
        return None
    css_all, body_all, js_all = [], [], []
    for h in hosts:
        raw = (hdir / h["src"]).read_text(encoding="utf-8")
        m = re.search(r"<template>([\s\S]*)</template>", raw)
        inner = m.group(1) if m else raw
        rid = "R-" + h["id"]
        css = "\n".join(re.findall(r"<style[^>]*>([\s\S]*?)</style>", inner))
        js = "\n".join(re.findall(r"<script>([\s\S]*?)</script>", inner))
        body = re.sub(r"<script>[\s\S]*?</script>", "", re.sub(r"<style[^>]*>[\s\S]*?</style>", "", inner))
        body = body.replace('<div id="root"', f'<div id="{rid}"', 1)
        # 장면 안 시각(data-start)은 이 펼친 페이지가 직접 다룬다(layout.js 가 전체 시각으로 숨기지 않게 이름을 바꿈)
        body = re.sub(r'\sdata-start="', ' data-ls="', body)
        body = re.sub(r'\sdata-duration="', ' data-ld="', body)
        css_all.append(re.sub(r"#root\b", "#" + rid, css))
        body_all.append(f'<div id="H-{h["id"]}" class="vg-host" style="position:absolute;left:0;top:0;width:{W}px;height:{H}px;z-index:{h["z"]}">{body}</div>')
        js_all.append(f"<script>(function(){{ {js} }})();</script>")
    idx_css = "\n".join(re.findall(r"<style[^>]*>([\s\S]*?)</style>", index))
    gsap = next((p for p in ["assets/vendor/gsap.min.js", "assets/gsap.min.js"] if (proj / p).exists()), None)
    tl_json = json.dumps([{"id": h["id"], "start": h["start"], "dur": h["dur"]} for h in hosts])
    page = f"""<!doctype html><html><head><meta charset="utf-8"><base href="{proj.as_uri()}/">
{f'<script src="{gsap}"></script>' if gsap else ''}
<style>{idx_css}
.vg-host{{pointer-events:none}} .vg-host *{{pointer-events:auto}} /* 펼치려고 감싼 상자는 화면에 없는 것: 가려짐 검사에서 맞지 않게(안의 요소는 원래대로) */
{chr(10).join(css_all)}</style></head><body style="margin:0;width:{W}px;height:{H}px;position:relative;overflow:hidden">
{chr(10).join(body_all)}
<script>window.__timelines = {{}};</script>
{chr(10).join(js_all)}
<script>
// 장면 뿌리 상자(#root)는 칠하지 않는 그릇 — 배경이 없으면 가려짐 검사에서 맞지 않게(안의 요소는 원래대로 검사)
document.querySelectorAll(".vg-host > *").forEach((r) => {{ const cs = getComputedStyle(r); if (cs.backgroundColor === "rgba(0, 0, 0, 0)" && cs.backgroundImage === "none") r.style.pointerEvents = "none"; }});
window.__tls = window.__timelines; const HOSTS = {tl_json};
window.__seekAll = (t) => {{
  for (const h of HOSTS) {{
    const loc = t - h.start, on = loc >= 0 && loc < h.dur, el = document.getElementById("H-" + h.id);
    el.style.display = on ? "" : "none";
    if (!on) continue;
    if (window.__tls[h.id]) window.__tls[h.id].seek(Math.max(0, loc), false);
    el.querySelectorAll("[data-ls]").forEach((c) => {{ const s = +c.dataset.ls, d = +(c.dataset.ld || 1e9); c.style.display = loc >= s && loc < s + d ? "" : "none"; }});
  }}
}};
window.__timelines = {{ flat: {{ seek() {{}} }} }}; // layout.js 는 첫 시간표를 전체 시각으로 돌리므로 빈 것을 준다(장면 시간표는 __seekAll 이 돌림)
</script></body></html>"""
    fp = proj / "gate" / "_flat.html"
    fp.write_text(page, encoding="utf-8")
    return fp


def main():
    args = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and sys.argv[i - 1] not in ("--step", "--html-dir")]
    step = 0.2
    if "--step" in sys.argv:
        step = float(sys.argv[sys.argv.index("--step") + 1])
    proj, mp4 = Path(args[0]).resolve(), Path(args[1]).resolve()
    out = proj / "gate"
    out.mkdir(exist_ok=True)
    for f in out.glob("*.png"):
        f.unlink()
    fails, warns = [], []

    # ---------- 1. 문구 검사 (화면 글자 + 대사 + 자막) ----------
    hdir = Path(sys.argv[sys.argv.index("--html-dir") + 1]).resolve() if "--html-dir" in sys.argv else proj
    html = (hdir / "index.html").read_text(encoding="utf-8")
    comps = sorted((hdir / "compositions").glob("*.html")) if (hdir / "compositions").exists() else []
    if comps:  # 하위 합성의 글자·구조도 문구·대표 지시 검사에 넣는다
        html = html + "\n" + "\n".join(c.read_text(encoding="utf-8") for c in comps)
    texts = [("화면", re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)[\s\S]*?</\1>", " ", html)))]
    for name in ("lines.json", "script.json", "caption.txt"):
        p = proj / name
        if p.exists():
            texts.append((name, p.read_text(encoding="utf-8")))
    for src, t in texts:
        for rule in RULES["banned"]:
            for m in re.finditer(rule["re"], t):
                ctx = t[max(0, m.start() - 15): m.end() + 15].replace("\n", " ")
                fails.append({"check": "금지 문구", "why": rule["why"], "where": src, "text": ctx.strip()})

    # ---------- 1-2. 대표 지시 위반(HTML 구조: 배경음악·출처 줄 등) ----------
    for rule in RULES.get("html_forbid", []):
        m = re.search(rule["re"], html)
        if m:
            fails.append({"check": "대표 지시", "why": rule["why"], "where": "index.html", "text": m.group(0)[:60]})

    # ---------- 2. 화면 배치 검사 (브라우저에서 시간대별로) ----------
    from playwright.sync_api import sync_playwright
    js = (HERE / "layout.js").read_text(encoding="utf-8")
    total = float(re.search(r'data-composition-id="[^"]+"[^>]*data-duration="([\d.]+)"', html).group(1))
    flat = flatten(proj, hdir)
    hits = {}  # key -> list of times
    hook = {"big": False}
    end_txt = []  # 마지막 5초에 보인 글자(끝 안내 검사)
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": W, "height": H})
        pg.add_init_script("window.__timelines = {};")
        pg.goto(flat.as_uri() if flat else proj.joinpath("index.html").as_uri())
        pg.wait_for_function("Object.keys(window.__timelines).length > 0", timeout=20000)
        pg.evaluate("document.fonts.ready")
        pg.wait_for_timeout(400)
        pg.evaluate(js + "\n;0")
        t = 0.0
        while t < total - 0.05:
            if flat:
                pg.evaluate(f"window.__seekAll({t:.3f})")
            res = pg.evaluate(f"window.__gate({t:.3f}, {json.dumps(RULES['layout'])})")
            for f in res["fails"]:
                key = f["check"] + "|" + f["text"]
                hits.setdefault(key, {"f": f, "times": []})["times"].append(round(t, 2))
            if t <= RULES["hook"]["within_s"] and res["maxFont"] >= RULES["hook"]["min_font_px"]:
                hook["big"] = True
            if t >= total - 5:
                end_txt += res.get("texts", [])
            t += step
        # 여러 번(=0.6초 이상) 계속되는 문제만 진짜 문제로 본다(등장 중 잠깐 겹치는 건 제외).
        persist = max(1, round(RULES["layout"]["persist_s"] / step))
        for key, v in hits.items():
            f, times = v["f"], v["times"]
            run, best, prev = 0, 0, None
            for tt in times:
                run = run + 1 if prev is not None and abs(tt - prev - step) < 1e-3 else 1
                best, prev = max(best, run), tt
            need = 1 if f.get("instant") else persist
            if best >= need:
                item = {**f, "at": times[0], "times": f"{times[0]}~{times[-1]}초"}
                (fails if f.get("level", "FAIL") == "FAIL" else warns).append(item)
        # 문제 장면 캡처
        shot_times = sorted({x["at"] for x in fails if "at" in x})[:12]
        for st in shot_times:
            if flat:
                pg.evaluate(f"window.__seekAll({st})")
            pg.evaluate(f"window.__gate({st}, {json.dumps(RULES['layout'])}, true)")
            pg.screenshot(path=str(out / f"fail-{st:05.2f}s.png"))
        b.close()
    if not hook["big"]:
        fails.append({"check": "후킹", "why": f"첫 {RULES['hook']['within_s']}초 안에 {RULES['hook']['min_font_px']}px 이상 큰 글자(가격·숫자 훅)가 없음"})

    # ---------- 2-1. 릴스 v2 규칙(대표 2026-12-18 기획안 v2 승인: 실사례 25+15편 근거) ----------
    V2 = RULES.get("reels_v2")
    mcut = re.search(r'data-cut="(\w+)"', html)
    cut = mcut.group(1) if mcut else "ig"
    if V2:
        if not re.search(V2["end_cta_re"], " ".join(end_txt)):
            fails.append({"check": "끝 안내", "why": "마지막 5초 화면에 댓글 안내 글자가 없음(실사례: 끝 5초 안내 편이 댓글 비율 높음)"})
        mx = V2["max_s"].get(cut)
        if mx and total > mx and ('class="v2"' in html or V2.get("all")):  # 길이 기준은 v2 형식 편부터(12-18 이전 승인·예약 편 제외)
            fails.append({"check": "길이", "why": f"{cut} 판 {total:.1f}초 > 기준 {mx}초"})
        # 대표 2026-12-19 "밋밋하다 → 실제 릴스 효과·효과음, 끝에 크루즈알리미 작게+빠른 목소리": v2 편은 끝 꼬리표·효과 계획 필수
        if 'class="v2"' in html and V2.get("endtag_re"):
            if not re.search(V2["endtag_re"], html):
                fails.append({"check": "끝 꼬리표", "why": "마지막 0.8~1.2초 '크루즈알리미' 작은 글자+빠른 목소리가 없음(kit/endtag.mjs)"})
            fp = proj / "fx-plan.json"
            if not fp.exists():
                fails.append({"check": "효과", "why": "효과 계획(fx-plan.json, kit/reelfx.mjs)이 없음 — 켄번스·휙·펀치·팝·훅 흔들림"})
            else:
                fj = json.loads(fp.read_text(encoding="utf-8"))
                for f in fj.get("check", {}).get("fails", []):
                    fails.append({"check": "효과", "why": f})
                if not fj.get("credits"):
                    fails.append({"check": "효과음", "why": "실제 녹음 효과음 출처 기록(credits)이 없음 — kit/sfxbank.json 에서만"})

    # ---------- 2-2. 소재 장부(대표 2026-12-19 "같은 영상 반복"): 최근 30일 재사용·한 편 중복·분위기 컷 1개 ----------
    AL = RULES.get("asset_ledger")
    if AL:
        import os as _os
        kit = Path(_os.environ.get("CRUISE_DIR", "C:/Users/PC/video-studio/cruise")) / "kit" / "assetledger.mjs"
        if kit.exists():
            import subprocess as _sp
            r = _sp.run(["node", str(kit), "check", str(proj), "--json", str(out / "asset-ledger.json")], capture_output=True, text=True, encoding="utf-8", cwd=str(kit.parent.parent))
            try:
                for f in json.loads((out / "asset-ledger.json").read_text(encoding="utf-8"))["fails"]:
                    fails.append({"check": "소재 반복", "why": AL["why"][:60], "text": f})
            except Exception as e:
                warns.append({"check": "소재 반복", "why": f"장부 검사를 못 돌림: {e}", "text": (r.stderr or "")[:80]})
    # ---------- 2-2c. 컷 품질(대장 2026-12-21 "사람이 흐릿하게 크게 지나가는 컷은 대충 만든 티"): 영상·사진 컷마다 흐림·가림 ----------
    CQ = RULES.get("cut_quality")
    if CQ:
        import os as _os
        import subprocess as _sp
        cdir = Path(_os.environ.get("CRUISE_DIR", "C:/Users/PC/video-studio/cruise"))
        html_cq = (proj / "index.html").read_text(encoding="utf-8") if (proj / "index.html").exists() else ""
        files = []
        for m in re.finditer(r'class="clip cut"[^>]*data-img="([^"]+)"', html_cq):
            f = proj / m.group(1)
            if f.exists() and str(f) not in files:
                files.append(str(f))
        if files:
            r = _sp.run([sys.executable, str(cdir / "kit" / "cutquality.py"), *files, "--json", str(out / "cutquality.json")], capture_output=True, text=True, encoding="utf-8")
            try:
                for q in json.loads((out / "cutquality.json").read_text(encoding="utf-8")):
                    if q.get("bad"):
                        fails.append({"check": "컷 품질", "why": f"흐림·가림 — 선명도 {q.get('sharp')}·가림 {q.get('occl')}·잠깐 흐려짐 {q.get('dip')}", "text": Path(q["file"]).name})
            except Exception as e:
                warns.append({"check": "컷 품질", "why": f"컷 품질 검사를 못 돌림: {e}", "text": (r.stderr or "")[:80]})
    # ---------- 2-2b. 기획 겹침(대표 2026-12-21 "항상 새로운 기획 … 영상마다 기획이 달라야"): 편 폴더의 plan.json 을 기획 장부와 비교 ----------
    PO = RULES.get("plan_overlap")
    if PO and (proj / "plan.json").exists():
        import os as _os
        import subprocess as _sp
        cdir = Path(_os.environ.get("CRUISE_DIR", "C:/Users/PC/video-studio/cruise"))
        led = _os.environ.get("CRUISE_PLAN_LEDGER") or str(Path(_os.environ.get("CRUISE_QUEUE") or (cdir / "cloud" / "queue")) / "ledger" / "plans.json")
        r = _sp.run(["node", str(cdir / "cloud" / "plan.mjs"), "--check", str(proj / "plan.json"), "--ledger", led], capture_output=True, text=True, encoding="utf-8", cwd=str(cdir))
        try:
            res = json.loads((r.stdout or "").strip().splitlines()[-1])
            for f in res.get("fails", []):
                fails.append({"check": "기획 겹침", "why": PO["why"][:60], "text": f})
        except Exception as e:
            warns.append({"check": "기획 겹침", "why": f"기획 장부 검사를 못 돌림: {e}", "text": (r.stderr or "")[:80]})
    # ---------- 2-3. 말 = 장면(대표 2026-12-19): 자막마다 data-see(화면에 보이는 것) 필수, 렌더 뒤 CLIP 으로 화면↔장면 확인 ----------
    SM = RULES.get("scene_match")
    if SM and 'class="clip sub"' in html:
        nosee = len(re.findall(r'class="clip sub"(?![^>]*data-see="[^"]+")', html))
        if nosee:
            fails.append({"check": "말=장면", "why": f"자막 {nosee}줄에 장면 설명(data-see)이 없음 — 장면을 먼저 정하고 대사를 쓴다"})
        if "--pre" not in sys.argv and not nosee:
            import subprocess as _sp
            r = _sp.run([sys.executable, str(HERE / "scenematch.py"), str(proj), str(mp4), "--json", str(out / "scenematch.json")], capture_output=True, text=True, encoding="utf-8")
            try:
                for row in json.loads((out / "scenematch.json").read_text(encoding="utf-8"))["rows"]:
                    if row["fail"]:
                        fails.append({"check": "말=장면", "why": f"화면↔장면 순위 {row['rank']}/{row['of']}·cos {row['cos']}" + (f"·낱말 없음 {','.join(row['miss'])}" if row.get('miss') else ""), "text": row["text"], "at": row["t"]})
            except Exception as e:
                fails.append({"check": "말=장면", "why": f"일치 검사를 못 돌림: {e}", "text": (r.stderr or "")[-120:]})

    # --pre: 렌더 전 사전 검사(문구·대표 지시·배치·훅). 여기서 걸리면 렌더하지 않는다.
    if "--pre" in sys.argv:
        print(f"== video-gate 사전검사(렌더 전): {'FAIL' if fails else 'PASS'}  (FAIL {len(fails)})")
        for f in fails:
            print(" FAIL", f.get("check"), "-", f.get("why"), "|", f.get("text", "")[:50], f.get("times", ""))
        sys.exit(1 if fails else 0)

    # ---------- 3. 렌더 파일 검사 ----------
    if not mp4.exists():
        fails.append({"check": "렌더", "why": "mp4 없음"})
    else:
        pr = json.loads(sh(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration",
                             "-of", "json", str(mp4)]).stdout)
        v = [s for s in pr["streams"] if s["codec_type"] == "video"]
        a = [s for s in pr["streams"] if s["codec_type"] == "audio"]
        dur = float(pr["format"]["duration"])
        if not v or (v[0]["width"], v[0]["height"]) != (W, H):
            fails.append({"check": "렌더", "why": "1080x1920 세로 영상이 아님"})
        if not a:
            fails.append({"check": "소리", "why": "소리 트랙 없음"})
        if abs(dur - total) > 0.5:
            fails.append({"check": "렌더", "why": f"길이 {dur:.1f}초 ≠ 설계 {total:.1f}초"})
        bd = sh(["ffmpeg", "-hide_banner", "-i", str(mp4), "-vf", "blackdetect=d=0.3:pix_th=0.08", "-an", "-f", "null", "-"]).stderr
        for m in re.finditer(r"black_start:([\d.]+) black_end:([\d.]+)", bd):
            fails.append({"check": "검은 화면", "why": f"{m.group(1)}~{m.group(2)}초 화면이 까맣게 비어 있음"})
        # 0초부터 움직임: 0.05초와 0.6초 화면 차이
        ps = sh(["ffmpeg", "-hide_banner", "-ss", "0.05", "-i", str(mp4), "-ss", "0.6", "-i", str(mp4), "-frames:v", "1",
                 "-filter_complex", "[0:v][1:v]psnr", "-f", "null", "-"]).stderr
        m = re.search(r"average:([\d.inf]+)", ps)
        if m and (m.group(1) == "inf" or float(m.group(1)) > RULES["hook"]["static_psnr"]):
            fails.append({"check": "후킹", "why": "첫 0.6초 동안 화면이 거의 안 움직임(0초부터 움직여야 함)"})
        if a:
            ln = sh(["ffmpeg", "-hide_banner", "-i", str(mp4), "-af", "ebur128", "-f", "null", "-"]).stderr
            m = re.findall(r"I:\s+(-?[\d.]+) LUFS", ln)
            if m:
                lufs = float(m[-1])
                lo, hi = RULES["audio"]["lufs"]
                if not lo <= lufs <= hi:
                    fails.append({"check": "소리", "why": f"전체 크기 {lufs} LUFS (기준 {lo}~{hi})"})
            vs = sh(["ffmpeg", "-hide_banner", "-t", "1", "-i", str(mp4), "-af", "volumedetect", "-vn", "-f", "null", "-"]).stderr
            m = re.search(r"max_volume: (-?[\d.]+) dB", vs)
            if m and float(m.group(1)) < -30:
                fails.append({"check": "후킹", "why": "첫 1초가 조용함(시작부터 소리가 나야 함)"})
            # 죽은 구간(2026-12-19 대표 "소리 없이 너무 긴 구간", 대장 허락): 첫 소리부터 끝 꼬리표 시작까지 대사·효과음이
            # 0.8초 넘게 없으면 FAIL. 꼬리표 시작 = index.html 의 brand-end/endtag data-start, 없으면 끝 2.5초 전
            DA = RULES.get("dead_air", {"db": -40, "max_s": 0.8})
            mt = re.search(r'id="(?:brand-end|endtag)"[^>]*data-start="([\d.]+)"', html) or re.search(r'data-start="([\d.]+)"[^>]*id="(?:brand-end|endtag)"', html)
            end_at = float(mt.group(1)) if mt else max(0.0, dur - 2.5)
            sd = sh(["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-af", f"silencedetect=n={DA['db']}dB:d={DA['max_s']}", "-f", "null", "-"]).stderr
            st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", sd)]
            en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", sd)]
            for i, s0 in enumerate(st):
                e0 = en[i] if i < len(en) else dur
                if s0 < 0.05 or s0 >= end_at - 0.05:
                    continue
                d = min(e0, end_at) - s0
                if d > DA["max_s"]:
                    fails.append({"check": "죽은 구간", "why": f"{s0:.2f}~{min(e0, end_at):.2f}초 {d:.2f}초 동안 소리 없음(대사·효과음, {DA['db']}dB) > {DA['max_s']}초"})
        # 12-21 품질 기획 4번 "대충 만든 티" 8개(새 형식: 뿌리에 data-q3). 크루즈 kit/qcheck.mjs 와 같은 기준
        if re.search(r'id="root"[^>]*data-q3=', html):
            fails += q3_checks(html, mp4, dur)
        # 전체 시트(눈 검사용)
        sh(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mp4), "-vf",
            f"fps={12/max(dur,1):.4f},scale=270:-1,tile=6x2", "-frames:v", "1", str(out / "sheet.jpg")])

    report = {"project": str(proj), "mp4": str(mp4), "fails": fails, "warns": warns,
              "result": "PASS" if not fails else "FAIL", "checked_at": time.strftime("%Y-%m-%d %H:%M:%S")}
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    passf = Path(str(mp4) + ".gate-pass.json")
    if passf.exists():
        passf.unlink()
    print(f"== video-gate: {report['result']}  (FAIL {len(fails)} · WARN {len(warns)})")
    for x in fails:
        print(" FAIL", x["check"], "-", x["why"], "|", x.get("text", ""), x.get("times", ""))
    for x in warns:
        print(" WARN", x["check"], "-", x["why"], "|", x.get("text", ""), x.get("times", ""))
    print(" 시트:", out / "sheet.jpg")
    if fails:
        sys.exit(1)
    st = mp4.stat()
    h = hashlib.sha1(mp4.read_bytes()[:4_000_000]).hexdigest()
    passf.write_text(json.dumps({"size": st.st_size, "mtime": st.st_mtime, "sha1_head": h,
                                 "checked_at": report["checked_at"], "eyes": False}, ensure_ascii=False), encoding="utf-8")
    print(" 자동 검사 통과 →", passf.name, "(눈 검사 후 sign 명령으로 eyes=true 를 남겨야 최종 완료)")


def q3_checks(html, mp4, dur):
    """대충 만든 티 8개: 1 무음>0.5초·말 빈틈>0.5초 / 2 문장 끝-컷 일치 80% / 3 안 움직이는 같은 그림>2.7초 / 4 0초 글자·첫 말 0.3초
    / 5 글꼴≤2·유채색 글자 색≤2·자막 자리 1곳 / 6 같은 카드 연속 / 7 숫자 없는 문장 연속 / 8 그런데 1번(40~55%)·끝 질문 1번·4초 안 예고"""
    F = []
    A = lambda t: dict(re.findall(r'([\w-]+)="([^"]*)"', t))
    tags = lambda cls: [A(m.group(0)) for m in re.finditer(r'<[a-z]+[^>]*class="[^"]*\b' + cls + r'\b[^"]*"[^>]*>', html)]
    un = lambda x: x.replace("&quot;", '"').replace("&amp;", "&").replace("&lt;", "<")
    sents = sorted([{"role": a.get("data-role", ""), "say": un(a.get("data-say", "")), "start": float(a["data-start"]), "end": float(a["data-start"]) + float(a["data-duration"]), "vo": float(a.get("data-vo", 0) or 0)} for a in tags("sent")], key=lambda x: x["start"])
    cuts = sorted([{"img": a.get("data-img", ""), "moving": a.get("data-moving") == "1", "start": float(a["data-start"]), "dur": float(a["data-duration"])} for a in tags("cut")], key=lambda x: x["start"])
    q = lambda why, text="": F.append({"check": "대충 만든 티", "why": why, "text": text})
    if not sents:
        q("새 형식 문장 표시(.sent)가 없음")
        return F
    mt = re.search(r'id="endtag"[^>]*data-start="([\d.]+)"', html)
    body = float(mt.group(1)) if mt else sents[-1]["end"]
    # 1
    sd = sh(["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-af", "silencedetect=n=-40dB:d=0.5", "-f", "null", "-"]).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", sd)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", sd)]
    for i, s0 in enumerate(st):
        e0 = min(en[i] if i < len(en) else dur, body)
        if 0.05 <= s0 < body - 0.05 and e0 - s0 > 0.5:
            q(f"1 무음 {s0:.2f}~{e0:.2f}초 > 0.5초")
    for a, b in zip(sents, sents[1:]):
        if a["vo"] and b["start"] - (a["start"] + a["vo"]) > 0.5:
            q(f"1 말 빈틈 {b['start'] - a['start'] - a['vo']:.2f}초 > 0.5초", a["say"][:20])
    # 2
    ends = [x["end"] for x in sents[:-1]]
    if ends:
        r = sum(1 for e in ends if any(abs(c["start"] - e) <= 0.15 for c in cuts)) / len(ends)
        if r < 0.8:
            q(f"2 문장 끝-컷 일치 {r*100:.0f}% < 80%")
    # 3
    for c in cuts:
        if not c["moving"] and c["dur"] > 2.701:
            q(f"3 같은 그림 {c['dur']:.2f}초 > 2.7초", c["img"])
    # 4
    zero = any(re.search(r"[가-힣0-9]", re.sub(r"<[^>]+>", "", m.group(1))) for m in re.finditer(r'<div[^>]*class="clip[^"]*"[^>]*data-start="0"[^>]*>([\s\S]*?)</div>', html))
    if not zero:
        q("4 0초 프레임에 글자가 없음")
    if sents[0]["start"] > 0.3:
        q(f"4 첫 말 {sents[0]['start']}초 > 0.3초")
    # 5
    css = "\n".join(re.findall(r"<style>([\s\S]*?)</style>", html))
    fonts = set(re.findall(r'@font-face\{font-family:"?([^";]+)"?', css))
    if len(fonts) > 2:
        q(f"5 글꼴 {len(fonts)}종 > 2", ", ".join(sorted(fonts)))
    def chroma(h):
        v = int(h[1:], 16); r, g, b = v >> 16, (v >> 8) & 255, v & 255
        return max(r, g, b) - min(r, g, b) > 40
    cols = {c.upper() for c in re.findall(r'(?:^|[;{\s])color:\s*(#[0-9A-Fa-f]{6})', css) if chroma(c)}
    if len(cols) > 2:
        q(f"5 유채색 글자 색 {len(cols)}개 > 2", ", ".join(sorted(cols)))
    tops = {(re.search(r'style="[^"]*top:\s*([\d.]+)px', m.group(0)) or [None, "css"])[1] for m in re.finditer(r'<div[^>]*class="clip sub"[^>]*>', html)}
    if len(tops) > 1:
        q(f"5 자막 자리 {len(tops)}곳")
    # 6
    cards = sorted([(float(t), k) for k, t in re.findall(r'<div[^>]*data-card="([^"]+)"[^>]*data-start="([\d.]+)"', html)])
    for (t0, k0), (t1, k1) in zip(cards, cards[1:]):
        if k0 == k1:
            q(f"6 같은 모양 카드 연속: {k1}", f"{t0}·{t1}초")
    # 7
    for a, b in zip(sents, sents[1:]):
        if not re.search(r"\d", a["say"]) and not re.search(r"\d", b["say"]):
            q("7 숫자 없는 문장 2개 연속", f"{a['say'][:16]} / {b['say'][:16]}")
    # 8
    fl = [x for x in sents if x["role"] == "flip"]
    if len(fl) != 1:
        q(f"8 뒤집기 {len(fl)}번(1번이어야)")
    else:
        mid = (fl[0]["start"] + fl[0]["end"]) / 2 / body
        if not 0.4 <= mid <= 0.55:
            q(f"8 뒤집기 위치 {mid*100:.0f}%(40~55%)")
        if not re.search(r"그런데|근데|대신|하지만", fl[0]["say"]):
            q("8 뒤집기 문장에 '그런데'가 없음", fl[0]["say"])
    ak = [x for x in sents if x["role"] == "ask"]
    if len(ak) != 1 or ak[0]["start"] < body * 0.75 or not re.search(r"\?|어느|어디|뭐가|어떤", ak[0]["say"]):
        q("8 끝 고르기 질문이 1번, 끝에 있어야 함")
    te = [x for x in sents if x["role"] == "tease"]
    if not te or te[0]["start"] > 4.0 or "끝에" not in te[0]["say"]:
        q("8 4초 안 '○○은 끝에' 예고 없음")
    return F


if __name__ == "__main__":
    main()
