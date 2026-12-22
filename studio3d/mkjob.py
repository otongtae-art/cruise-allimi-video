# 조각 목록 만들기: python mkjob.py <spp> <pct> <한 조각 장 수> <몇 장마다> <동시 작업 수> [장면,장면]
import json,sys,os
H=os.path.dirname(os.path.abspath(__file__)); T=json.load(open(H+"/ep01/tl.json")); L=T["lines"]; spp,pct,ch,st,mx=map(int,sys.argv[1:6]); only=sys.argv[6].split(",") if len(sys.argv)>6 else None; out=[]
for k in ["l1","l2","l3","l4a","l4b","l5","l6","l7","l8","tag"]:
    if only and k not in only: continue
    a,b=round(L[k]["s"]*30),round(L[k]["e"]*30); f=list(range(a,b,st)); n=max(1,-(-len(f)//ch)); q=-(-len(f)//n)
    for i in range(0,len(f),q): g=f[i:i+q]; out.append([k,f"{g[0]}-{g[-1]}" if st==1 else ",".join(map(str,g))])
json.dump({"spp":spp,"pct":pct,"max":mx,"tasks":out},open(H+"/jobs/render.json","w")); print(len(out),out[:3])
