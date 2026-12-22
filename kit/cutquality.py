# 컷 품질(12-21 대장 "사람이 흐릿하게 크게 지나가는 컷은 대충 만든 티"): 영상·사진 컷의 흐림·가림을 잰다.
#   python kit/cutquality.py <파일…> [--json out.json]
# 재는 것(OpenCV, 모델 없음):
#   sharp   = 프레임별 선명도(라플라시안 분산, 가로 540px 회색) 중앙값
#   occl    = 프레임을 8x8 칸으로 나눠, 평소(그 칸의 시간 중앙값)엔 선명한데 그 프레임에서 15% 아래로 흐려진 칸의 비율 — 프레임 중 가장 큰 값
#             (가까이 지나가는 사람·물체가 흐릿하게 화면을 덮으면 커진다. 하늘·바다처럼 늘 밋밋한 칸은 세지 않음)
#   dip     = 가장 흐린 프레임 선명도 / 중앙값(잠깐 흐려지는 순간)
# 판정(rules: 아래 상수): sharp < SHARP_MIN 이거나, occl > OCCL_MAX 이거나, dip < DIP_MIN 이면 bad
import sys, json, cv2, numpy as np
SHARP_MIN, OCCL_MAX, DIP_MIN = 40.0, 0.20, 0.25
def frames(path, n=14):
    if path.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
        im = cv2.imread(path); return [im] if im is not None else []
    cap = cv2.VideoCapture(path); tot = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1; out = []
    for k in range(n):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int((k + 0.5) * tot / n)); ok, im = cap.read()
        if ok: out.append(im)
    cap.release(); return out
def score(path):
    F = frames(path)
    if not F: return {"file": path, "error": "못 읽음", "bad": True}
    sh, cells = [], []
    for im in F:
        h, w = im.shape[:2]; g = cv2.cvtColor(cv2.resize(im, (540, int(540 * h / w))), cv2.COLOR_BGR2GRAY)
        L = cv2.Laplacian(g, cv2.CV_64F); sh.append(float(L.var()))
        H, W = L.shape; cells.append([float(L[i*H//8:(i+1)*H//8, j*W//8:(j+1)*W//8].var()) for i in range(8) for j in range(8)])
    C = np.array(cells); cm = np.median(C, axis=0); live = cm > max(30.0, 0.2 * float(np.median(cm)))
    occl = float(max(((row < 0.15 * cm) & live).mean() for row in C)) if len(F) > 1 else 0.0
    med = float(np.median(sh)); dip = float(min(sh) / med) if med else 0.0
    bad = med < SHARP_MIN or occl > OCCL_MAX or dip < DIP_MIN
    return {"file": path, "sharp": round(med, 1), "occl": round(occl, 2), "dip": round(dip, 2), "bad": bool(bad)}
if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]; out = None
    if "--json" in sys.argv: out = sys.argv[sys.argv.index("--json") + 1]; a = [x for x in a if x != out]
    R = [score(f) for f in a]
    for r in R: print(("BAD " if r["bad"] else "ok  ") + json.dumps(r, ensure_ascii=False))
    if out: open(out, "w", encoding="utf-8").write(json.dumps(R, ensure_ascii=False, indent=1))
