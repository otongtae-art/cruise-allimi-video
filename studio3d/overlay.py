# 글자 층 뽑기. 전체: python overlay.py <index 폴더> <출력 폴더>   미리 보기: ... --on <그림 폴더> <출력.jpg> <칸> <프레임,프레임>
import sys,os,io,re,glob
from pathlib import Path
from playwright.sync_api import sync_playwright
P=Path(sys.argv[1]).resolve(); h=(P/"index.html").read_text(encoding="utf-8"); END=float(re.search(r'data-composition-id="[^"]+"[^>]*data-duration="([\d.]+)"',h).group(1)); N=round(END*30)
with sync_playwright() as p:
    b=p.chromium.launch(); g=b.new_page(viewport={"width":1080,"height":1920}); er=[]; g.on("pageerror",lambda e:er.append(str(e))); g.goto((P/"index.html").as_uri()); g.evaluate("document.fonts.ready"); g.wait_for_timeout(500)
    shot=lambda n:(g.evaluate("t=>window.__show(t)",min((n+.5)/30,END-.001)),g.screenshot(omit_background=True))[1]
    if "--on" in sys.argv:
        from PIL import Image
        i=sys.argv.index("--on"); d,out,c,fr=sys.argv[i+1:i+5]; c=int(c); fr=[int(x) for x in fr.split(",")] if fr!="all" else sorted(int(os.path.basename(f)[1:6]) for f in glob.glob(d+"/f*.jpg")); w=int(os.environ.get("W","400")); H=w*16//9; S=Image.new("RGB",(c*w,-(-len(fr)//c)*H))
        for k,n in enumerate(fr):
            a=Image.open(f"{d}/f{n:05d}.jpg").convert("RGB").resize((1080,1920),Image.LANCZOS); o=Image.open(io.BytesIO(shot(n))); a.paste(o,(0,0),o); S.paste(a.resize((w,H),Image.LANCZOS),(k%c*w,k//c*H))
        S.save(out,quality=90)
    else:
        o=Path(sys.argv[2]); o.mkdir(parents=True,exist_ok=True); a,z=(int(x) for x in os.environ.get("RANGE",f"0-{N}").split("-"))
        for n in range(a,min(z,N)): (o/f"{n:05d}.png").write_bytes(shot(n))
    b.close(); print("오류",er[:4],"장",N)
    if er: sys.exit(1)
