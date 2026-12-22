# 줄 안의 긴 쉼만 줄인다(말소리는 그대로, 배속 없음): python trim.py <in.wav> <out.wav> <남길 쉼 초>
import sys,wave,numpy as np
w=wave.open(sys.argv[1]); p=w.getparams(); x=np.frombuffer(w.readframes(p.nframes),np.int16).reshape(-1,p.nchannels); keep=float(sys.argv[3]); sr=p.framerate; h=sr//100
e=[20*np.log10(np.sqrt((x[i:i+h].astype(float)**2).mean())/32768+1e-9) for i in range(0,len(x)-h,h)]; q=[v<-38 for v in e]; out=[]; i=0; last=0; n=len(q)
while i<n:
    if q[i]:
        j=i
        while j<n and q[j]: j+=1
        d=(j-i)*h
        if i>5 and j<n-2 and d>keep*sr:
            cut=int(d-keep*sr); a=i*h+int(keep*sr/2); f=np.linspace(1,0,h)[:,None]; seg=x[last:a+h].astype(float); nx=x[a+cut:a+cut+h].astype(float); seg[-h:]=seg[-h:]*f+nx*(1-f); out.append(seg.astype(np.int16)); last=a+cut+h; print("쉼 %.2f초 → %.2f (%.2f초 자리)"%(d/sr,keep,i*h/sr))
        i=j
    else: i+=1
out.append(x[last:]); y=np.concatenate(out); o=wave.open(sys.argv[2],"wb"); o.setparams(p); o.writeframes(y.tobytes()); print("길이 %.3f → %.3f"%(len(x)/sr,len(y)/sr))
