# -*- coding: utf-8 -*-
"""썸네일(표지) 최종 검사. 영상과 같은 기준 + 표지 전용 기준.
사용: python thumb.py <covers 폴더>
  폴더 안의 reels-cover.html(1080x1920), thumb.html(1280x720)을 열어
  - 금지 문구, 줄바꿈, 간격, 겹침, 가려짐(layout.js)
  - 안전 영역: 릴스 표지는 프로필 격자 3:4(가로 0~1080, 세로 240~1680) 안쪽 60px
               유튜브 썸네일은 가장자리 40px + 오른쪽 아래 재생시간 칸(x>1080, y>610) 비우기
  - 훅: 가장 큰 글자 릴스 표지 ≥160px, 썸네일 ≥130px
  를 보고 jpg 를 찍는다. 통과하면 thumbs.gate-pass.json(파일 sha1) + thumbs-sheet.jpg.
"""
import json, re, sys, hashlib, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
RULES = json.loads((HERE / "rules.json").read_text(encoding="utf-8"))
LAYOUT = (HERE / "layout.js").read_text(encoding="utf-8")
SPECS = {
    "reels-cover": dict(W=1080, H=1920, safe=dict(x0=60, x1=1020, y0=300, y1=1620), hook=160),
    "thumb": dict(W=1280, H=720, safe=dict(x0=40, x1=1240, y0=40, y1=680), hook=130, avoid=(1080, 610)),
}

def main():
    d = Path(sys.argv[1]).resolve()
    fails, shots = [], []
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, sp in SPECS.items():
            html = d / f"{name}.html"
            if not html.exists():
                fails.append(f"{name}: 파일 없음"); continue
            pg = b.new_page(viewport={"width": sp["W"], "height": sp["H"]})
            pg.goto(html.as_uri()); pg.wait_for_timeout(600)
            text = pg.evaluate("document.body.innerText")
            for r in RULES["banned"]:
                m = re.search(r["re"], text)
                if m: fails.append(f"{name}: 금지 문구 '{m.group(0)}' — {r['why']}")
            pg.evaluate("window.__timelines={};" + LAYOUT + "\n;0")
            cfg = dict(RULES["layout"]); cfg.update(W=sp["W"], H=sp["H"], safe=sp["safe"])
            res = pg.evaluate(f"window.__gate(0, {json.dumps(cfg)})")
            for f in res["fails"]:
                fails.append(f"{name}: {f['check']} - {f['why']} | {f.get('text','')[:40]}")
            if res["maxFont"] < sp["hook"]:
                fails.append(f"{name}: 훅 글자가 작음({res['maxFont']:.0f}px < {sp['hook']}px)")
            if "avoid" in sp:
                ax, ay = sp["avoid"]
                hit = pg.evaluate(f"""[...document.querySelectorAll('body *')].filter(e=>[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())).some(e=>{{const r=e.getBoundingClientRect();return r.right>{ax}&&r.bottom>{ay}}})""")
                if hit: fails.append(f"{name}: 오른쪽 아래 재생시간 칸에 글자가 있음")
            jpg = d / f"{name}.jpg"
            pg.screenshot(path=str(d / f"{name}.png"))
            from subprocess import run
            run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(d / f"{name}.png"), "-q:v", "2", str(jpg)], check=True)
            shots.append(jpg)
            pg.close()
        b.close()
    if len(shots) == 2:
        from subprocess import run
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(shots[0]), "-i", str(shots[1]), "-filter_complex",
             "[0]scale=-1:960[a];[1]scale=960:-1,pad=960:960:0:(oh-ih)/2:color=0x111111[b];[a][b]hstack", str(d / "thumbs-sheet.jpg")], check=True)
    pf = d / "thumbs.gate-pass.json"
    if fails:
        if pf.exists(): pf.unlink()
        print("== thumb-gate: FAIL", len(fails)); [print(" FAIL", f) for f in fails]; sys.exit(1)
    pf.write_text(json.dumps({s.name: hashlib.sha1(s.read_bytes()).hexdigest() for s in shots} | {"at": time.strftime("%Y-%m-%d %H:%M:%S")}, ensure_ascii=False), encoding="utf-8")
    print("== thumb-gate: PASS  → 이제 thumbs-sheet.jpg 를 직접 보고 sign.py")

main()
