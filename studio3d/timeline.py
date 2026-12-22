# 목소리 파일 + 낱말 시각 → ep01/tl.json (문장 시각, 프레임마다 입 벌어짐·너비, 동작 맞출 낱말). python timeline.py <narration 폴더> <ep 폴더>
import sys,json,wave,os,math
import numpy as np
A,EP=sys.argv[1:3]; FPS=30; LN=json.load(open(f"{EP}/lines.json",encoding="utf-8")); P=json.load(open(f"{EP}/picks.json",encoding="utf-8")); WD=json.load(open(f"{A}/words.json",encoding="utf-8")) if os.path.exists(f"{A}/words.json") else {}
GAP=P.get("gaps",{}); TAG=P.get("tagLen",2.6)
def rd(f):
    w=wave.open(f); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768; return x.reshape(-1,w.getnchannels()).mean(1),w.getframerate()
JU="ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
OP=dict(zip(JU,[1,.75,1,.75,.85,.7,.85,.7,.7,.95,.8,.7,.7,.5,.75,.65,.5,.5,.4,.45,.45])); WI=dict(zip(JU,[1,1.08,1,1.08,.92,1.08,.95,1.08,.6,.8,.85,.75,.6,.55,.7,.7,.7,.55,.95,1,1.15]))
L={}; t=0; op=[]; wi=[]; files={}
def add(k,f,end):
    global t
    x,sr=rd(f); n=round((end-t)*FPS); s0=round(t*FPS); W=WD.get(k,{}).get("words",[]); sy=[]
    for w,a,b in W:
        h=[c for c in w if "가"<=c<="힣"] or ["아"]
        for i,c in enumerate(h): sy.append((a+(b-a)*(i+.5)/len(h),JU[((ord(c)-0xAC00)%588)//28] if "가"<=c<="힣" else "ㅏ"))
    e=[]
    for i in range(n): a=int((i/FPS-.012)*sr); s=x[max(0,a):max(0,a)+int(.045*sr)]; e.append(float(np.sqrt((s**2).mean())) if len(s) else 0)
    pk=np.percentile([v for v in e if v>.01] or [1],85)
    for i in range(n):
        v=min(1,(e[i]/pk))**.8 if e[i]>.012 else 0; j=min(sy,key=lambda q:abs(q[0]-i/FPS))[1] if sy else "ㅏ"; op.append(v*OP[j]); wi.append(1+(WI[j]-1)*min(1,v*1.6))
for i,l in enumerate(LN):
    f=f"{A}/{P[l['id']]}"; x,sr=rd(f); d=len(x)/sr; e=round((t+d+GAP.get(l["id"],.16))*FPS)/FPS; add(l["id"],f,e); L[l["id"]]={"s":round(t,4),"e":round(e,4),"vo":round(d,3),"file":P[l["id"]]}; t=e
f=f"{A}/{P['tag']}"; e=round((t+TAG)*FPS)/FPS; add("tag",f,e); x,sr=rd(f); L["tag"]={"s":round(t,4),"e":round(e,4),"vo":round(len(x)/sr,3),"file":P["tag"]}
# 입: 살짝 부드럽게, 열릴 때는 빠르게
o=np.array(op); o2=o.copy()
for i in range(1,len(o)): o2[i]=o[i]*.8+o2[i-1]*.2 if o[i]>o2[i-1] else o[i]*.6+o2[i-1]*.4
w=np.convolve(np.pad(wi,1,"edge"),[.25,.5,.25],"valid"); W=P["w"]
if "cut4" in W: s,e=L["l4"]["s"],L["l4"]["e"]; m=round((s+W["cut4"])*FPS)/FPS; L["l4a"]={"s":s,"e":round(m,4)}; L["l4b"]={"s":round(m,4),"e":e}
json.dump({"fps":FPS,"END":L["tag"]["e"],"lines":L,"w":W,"open":[round(float(v),3) for v in o2],"wide":[round(float(v),3) for v in w]},open(f"{EP}/tl.json","w"),indent=None)
ch=sum(len(l["say"].replace(" ","")) for l in LN); vo=sum(L[l["id"]]["vo"] for l in LN); print("전체",L["tag"]["e"],"프레임",len(op),"글자",ch,"말속도(틈 포함)",round(ch/L["tag"]["s"],2),"말만",round(ch/vo,2)); print({k:(v["s"],v["e"]) for k,v in L.items()})
