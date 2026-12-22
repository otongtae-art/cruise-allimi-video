# 1편 "월요일에 바다로 출근" 장면들. 각 장면은 build → up(t)(장면 시작부터 초)를 돌려준다. rig.py 를 읽은 뒤 실행됨
TL=json.load(open(os.path.join(HERE,"ep01/tl.json"),encoding="utf-8")); FPS=TL["fps"]; LN=TL["lines"]
def lip(g):
    x=g*FPS; i=int(x); f=x-i; o,w=TL["open"],TL["wide"]; j=min(len(o)-1,i); k=min(len(o)-1,i+1); return o[j]*(1-f)+o[k]*f,w[j]*(1-f)+w[k]*f
def talk(U,t,s,bl,happy=False,brow=0,base=.0):
    o,w=lip(t+s); U.face(max(o,base),w,blinks(t,bl),happy,brow+o*.35); return o
def wave_arm(U,t,a,f=2.6,amp=.42,H=(-.80,-.16,1.40),up=1):
    # 손 흔들기: 팔꿈치를 축으로 손이 좌우로, 손목이 조금 늦게 따라감
    r=amp*sin(2*pi*f*t)*a; r2=amp*1.15*sin(2*pi*f*t-.7)*a
    h=(H[0]+.26*sin(r),H[1],H[2]-.06*(1-cos(r))); U.reach(-1,h,fing=(-.18+sin(r2)*.75,-.05,1),bend=(-.6,.05,-.8))
REST=(-.60,-.22,.62); HOLD=(.56,-.50,1.02)
def deckbg(isl=(-7,30,2.0,0),shp=(6.2,24,-1.4,.62,3.6),cl=((-5.5,38,9,1.9),(7,42,13,2.4)),x=(-8,8)):
    sw=Sea(.1,-1.6); rails(*x); I=grp(island,*isl) if isl else None; R=None
    if shp: R=empty(*shp[:3]); ship(R); R.scale=(shp[3],)*3; R.rotation_euler=(0,0,shp[4])
    C=[grp(cloud,*c) for c in cl]
    def up(t,v=.55):
        sw.up(t,ox=v*2*t)
        if I: I.location=(v*t,0,-1.05)
        if R: R.location=(shp[0]-.5*t,shp[1],shp[2]+.1*sin(1.5*t)); R.rotation_euler=(.012*sin(1.1*t),.02*sin(1.4*t+1),shp[4])
        for i,c in enumerate(C): c.location.x=.22*t*(1+.3*i)
    return up

def s1(s,D):
    bg=deckbg(); u=empty(); U=Unni(u); key((-2.4,-4.4,3.6),(0,0,1.5)); S.camera.data.dof.use_dof=True; S.camera.data.dof.aperture_fstop=2.8
    yaw=lambda t:K(t,(-.15,1.25),(.32,-.16,"o"),(.52,.13),(1.15,.02),(1.7,.14)); bob=lambda t:.07*abs(sin(2*pi*1.45*t))*K(t,(0,1),(1.9,.5))
    def up(t):
        bg(t); sq=K(t,(0,-.05),(.30,.07),(.46,-.035,"b"),(.7,0))
        U.place((-.05,-.2,0),(0,.02*sin(3*t),yaw(t)),1.12,sq-.18*(bob(t)-.03)); U.lean(.03*sin(2.2*t),K(t,(0,.1),(.45,-.05),(.9,.02))+.03*sin(2*pi*1.3*t))
        o=talk(U,t,s,(.42,1.62),brow=K(t,(0,.6),(.4,1),(1,.3),(1.5,1)),base=K(t,(0,.55),(.12,0)))
        U.head(.02-.07*o,.07+.07*sin(2*pi*.75*t+.4),K(t,(0,-.35),(.36,.12),(.7,0)),.012*o); U.hair(t,lambda q:yaw(q)+K(q,(0,-.35),(.36,.12),(.7,0)),bob)
        a=K(t,(0,.5),(.2,1)); H=K(t,(-.1,(-.66,-.25,1.05)),(.22,(-.80,-.16,1.42),"b")); wave_arm(U,t,a,H=H); U.reach(1,(HOLD[0],HOLD[1],HOLD[2]+.03*sin(4*t)),fing=(0,0,1),bend=(.6,.2,-.7))
        c=ss(t/D); l=(-1.7+2.1*c,-7.15-.2*c,2.45-.45*c); setcam(l,(-.02,0,aim(l,(-.02,0),47,(0,-.2,2.92),672-6*c)),47,7.1,.015*sin(1.2*t))
    return up

def cityrow(n,x0,x1,y,hmin,hmax,seed,cols,w=(.9,1.5)):
    R=random.Random(seed); wn=[]
    for i in range(n):
        x=x0+(x1-x0)*(i+.5)/n+R.uniform(-.2,.2); h=R.uniform(hmin,hmax); a=R.uniform(*w); yy=y+R.uniform(-.7,.7); c=R.choice(cols); box(x,yy,h/2,a,a,h,mat("c"+c,c,.55),.06)
        k=R.random()
        if k<.35: cone(x,yy,h+.25,.05,.02,.6,W())
        elif k<.6: box(x,yy,h+.1,a*.5,a*.5,.22,W(),.04)
        for j in range(int((h-.3)/.42)):
            for q in ((-.24,0,.24) if a>1.1 else (-.17,.17)):
                if R.random()<.8: wn.append((x+q*a,yy-a/2-.005,.35+j*.42,.15*a,.03,.2))
    bm=bmesh.new()
    for x,y,z,a,b,c in wn: bmesh.ops.create_cube(bm,size=1,matrix=Matrix.Translation((x,y,z))@Matrix.Diagonal((a,b,c,1)))
    me=bpy.data.meshes.new("wn"); bm.to_mesh(me); o=bpy.data.objects.new("wn",me); S.collection.objects.link(o); me.materials.append(GL())

def s2(s,D):
    sw=Sea(.13); r=empty(0,0,0); b=empty(); b.parent=r; ship(b); fo=Foam(r); pf=Puff(b,(-3.75,0,5.3),18); H=-.62; dx,dy=cos(H),sin(H); S.camera.data.dof.use_dof=False
    q=empty(); q.rotation_euler=(0,0,H)
    def quay():
        box(-3,5.6,.25,34,6.4,1.0,mat("quay","#d9d2c4",.8),.06); box(-3,2.42,.79,34,.18,.12,YEL(),.03)
        for i in range(12): cone(-18+i*2.7,2.75,.95,.13,.17,.4,NAVY(),bev=.03)
        cityrow(15,-20,13,7.2,2.2,5.6,8,["#fff3df","#ffb38a","#8fd0dc","#ffd76e","#f29b8f"])
        for x,c in ((-13.5,RED()),(-8.0,mat("mint","#5cc9b0",.4))):
            for a in (-.8,.8): box(x+a,4.0,2.6,.18,.18,3.8,c,.03)
            box(x,3.0,4.5,.32,5.4,.3,c,.04); box(x,4.0,3.2,1.8,.18,.18,c,.03); box(x,1.2,3.7,.04,.04,1.4,W(),0); box(x,1.2,2.9,.7,.5,.5,YEL(),.04)
        for i in range(9): box(-11+i*1.0-(3.9 if i>4 else 0),3.7,1.0+(.5 if i>4 else 0),.9,.55,.5,[RED(),YEL(),mat("mint","#5cc9b0"),W()][i%4],.03)
        box(-1.5,3.35,5.35,4.4,.18,2.2,NAVY(),.12); text("부산",-1.5,3.24,5.35,2.0,W(),(pi/2,0,0),None,.05)
        for a in (-1.5,1.5): box(-1.5+a,3.5,2.6,.2,.2,4.0,W(),.02)
    G=grp(quay); G.parent=q; hill=grp(island,6,34,3.2,0); C=[grp(cloud,*c) for c in ((-6,34,12.5,1.8),(9,38,14.5,2.2))]
    th=TL["w"].get("horn",.35)
    def up(t):
        p=K(t,(0,-3.6),(D+.3,3.2,"i")) if D>0 else 0; p=-3.6+1.0*t+1.05*t*t/2*1.6
        sw.up(t); r.location=(dx*p,dy*p,.10); r.rotation_euler=(0,0,H)
        h=t-th; sq=.05*math.exp(-3*h)*sin(16*h) if h>0 else -.012*ss(t/th)
        b.location=(0,0,.07*sin(1.7*t)); b.rotation_euler=(.016*sin(1.3*t),-.015+.02*sin(1.7*t+.8),0); b.scale=(1+sq*.5,1+sq*.5,1-sq)
        fo.up(t,K(t,(0,.9),(D,3.2))); pf.up(t,th,.8,-1.0)
        for i,c in enumerate(C): c.location.x=.3*t
        c=ss(t/D); setcam((5.2+3.4*c,-21-5.5*c,6.4+3.2*c),(-1.6+1.9*c,0,3.9+.35*c),37.5)
    return up

def reclined(U,sq=0,bx=0,a=.9,tw=0):
    U.place((bx,-.35,.95),(-a,0,tw),1.12,sq)
def lounge(second=False):
    bg=deckbg(isl=(-7,34,2.2,0) if not second else (5,32,2.0,0),shp=None,cl=((-6,40,11,2.0),(8,44,14,2.6),(0,46,17,1.7)),x=(-8,8)); g=empty(); bed(g,0)
    if second: bed(g,-1.42)
    u=empty(); U=Unni(u,phone=False,L="open",R="open"); U.hem.hide_render=True
    blanket(); S.camera.data.dof.use_dof=True; S.camera.data.dof.aperture_fstop=3.4; return bg,U
def s3(s,D):
    bg,U=lounge(); box(-1.22,-.1,.70,.62,.62,.08,WOOD(),.03); cone(-1.22,-.1,.35,.05,.05,.68,W()); cone(-1.22,-.1,.03,.24,.24,.05,W())
    box(1.02,-.45,.465,.46,.46,.06,WOOD(),.03); cone(1.02,-.45,.23,.04,.04,.44,W()); cone(1.02,-.45,.03,.17,.17,.05,W())
    gl=grp(lambda:(cone(1.0,.1,.30,.13,.17,.4,mat("juice","#ff9b3d",.15,e=.15,coat=.8)),cone(1.03,.1,.6,.015,.015,.45,RED(),(0,.25,0)),torus(1.14,.1,.5,.09,.03,YEL(),(pi/2,0,0)))); gl.location=(.02,-.55,.4)
    ck=clockset(); key((-2.6,-4.6,4.6),(0,.6,1.8),190); hit=TL["w"]["alarm"]; tf=.62; sp=[ball(0,0,-20,1,mat("foam","#f4fdff",.8,e=.15),seg=16) for _ in range(16)]; R=random.Random(9); J=[(R.uniform(-1,1),R.uniform(-1,1),R.uniform(.6,1)) for _ in sp]
    yaw=lambda t:K(t,(hit-.75,.0),(hit-.35,-.42),(hit+.12,-.5),(hit+.5,-.25),(hit+.85,.06))
    def up(t):
        bg(t,.4); reclined(U,.012*sin(2.4*t)-K(t,(hit-.12,0),(hit,.05),(hit+.2,0))); o=talk(U,t,s,(hit-.5,),happy=t<hit-.72 or t>hit+.55,brow=K(t,(hit-.4,0),(hit,1),(hit+.6,.2)))
        U.lean(0,.02*sin(1.8*t)); U.head(.50-.06*o,.05+.05*sin(1.9*t),yaw(t),.01*o); U.hair(t,yaw,lambda q:.02*sin(2.4*q))
        rest=(-.36,-.42,.62); A=U.loc((-.78,-.25,1.75)); B=U.loc((-1.02,-.22,1.17)); C=U.loc((-1.0,.35,1.95))
        H=K(t,(hit-.42,rest),(hit-.12,tuple(A)),(hit,tuple(B),"i"),(hit+.17,tuple(C),"o"),(hit+.55,tuple(C)),(hit+.95,rest)); up_=K(t,(hit-.42,0),(hit-.15,1),(hit+.55,1),(hit+.95,0))
        U.reach(-1,H,palm=(.25*up_,-1+.6*up_,-1.0*(1-up_)-.1),fing=None if up_>.5 else (.8,-.35,-.1)); U.reach(1,(.36,-.44,.66),palm=(0,.2,-1),fing=(-.8,-.3,.12),bend=(.8,.2,-.3))
        ring=1 if t<hit else 0; z0=1.105
        if t<hit: ck.location=(-1.22+.018*sin(75*t),-.1,z0+.035*abs(sin(38*t))); ck.rotation_euler=(0,.16*sin(62*t),-.25); ck.scale=(1.15,)*3
        else:
            q=(t-hit)/tf; k=min(1,q); ck.location=(-1.22-.95*k,-.1+15*k,z0+9.4*k-11.4*k*k*1.02+.0); ck.rotation_euler=(7*q,9*q,3*q); ck.scale=(1.15 if q<1 else 1e-4,)*3
        for b,j in zip(sp,J):
            q=t-hit-tf; b.scale=(1e-4,)*3
            if 0<q<.75: k=q/.75; b.location=(-2.17+j[0]*1.7*k,14.9+j[1]*k,-1.5+j[2]*(6.2*k-6.4*k*k)); b.scale=(max(1e-3,.42*(1-k)**.6),)*3
        c=ss(t/D); c2=K(t,(hit-.1,0),(hit+.55,1)); l=(-2.3+.9*c,-6.6+.1*c,3.5+.2*c2); q=(-.28-.22*c2+.2*c,.55); setcam(l,(*q,aim(l,q,43.5,(0,1.9,2.88),640+8*c2)),43.5,7.5,.02*sin(t))
    return up

def lantern(x,y,z,k=1):
    ball(x,y,z,.42*k,mat("lan","#e8362f",.4,e=.35),(1,1,.82),seg=28)
    for d in (-1,1): cone(x,y,z+d*.34*k,.2*k,.2*k,.09*k,YEL())
    cone(x,y,z-.62*k,.05*k,.03*k,.45*k,YEL())
def curvy_roof(x,y,z,w,m):
    cone(x,y,z,w,w*.30,w*.55,m,bev=.03); torus(x,y,z-w*.26,w*.97,.035*w,YEL()); cone(x,y,z+w*.38,w*.09,w*.05,w*.3,YEL())
    for i in range(4): a=i*pi/2+pi/4; ball(x+w*.98*cos(a),y+w*.98*sin(a),z-w*.21,.075*w,YEL(),(1,1,1.3),seg=16)
def tangerine(x,y,z,k):
    cone(x,y,z+.35*k,.12*k,.09*k,.7*k,WOOD()); R=random.Random(int(x*91+y*7))
    for i in range(6): ball(x+R.uniform(-.38,.38)*k,y+R.uniform(-.3,.3)*k,z+(.95+R.uniform(-.15,.35))*k,.42*k,mat("leaf","#3f9a4f",.7),seg=24)
    for i in range(11): a=R.uniform(pi,2*pi); e=R.uniform(-.5,.9); ball(x+.72*k*cos(a)*cos(e*.8),y+.66*k*sin(a),z+(1.05+.48*sin(e))*k,.115*k,mat("tang","#ff8a1f",.45,coat=.3),seg=18)
def sail(H,seed=3,bobk=1):
    sw=Sea(.15); r=empty(0,0,.10); b=empty(); b.parent=r; ship(b); fo=Foam(r,seed=seed); r.rotation_euler=(0,0,H); S.camera.data.dof.use_dof=False
    def up(t,v=3.2,x=0,y=0):
        sw.up(t,ox=x,oy=y); b.location=(0,0,.11*sin(2.0*t)*bobk); b.rotation_euler=(.022*sin(1.6*t),-.02+.036*sin(2.0*t+.9),0); fo.up(t,v)
    return up,r,b
def s4a(s,D):
    up0,r,b=sail(-.95)
    def city():
        cityrow(17,-17,17,30,5.5,13.5,21,["#7fb6d9","#a8d3e6","#f6e7cf","#5d92c4","#ffd9a0"],(1.4,2.1)); cityrow(14,-16,16,25.5,2.5,6.0,4,["#ffb38a","#fff3df","#f29b8f"],(1.3,1.9)); box(0,27,-.1,44,9,.7,mat("quay","#d9d2c4",.8),.1)
        for x in (-8.2,6.4): box(x,21.5,.9,2.2,2.2,1.6,mat("rw","#d9483b",.5),.08); curvy_roof(x,21.5,2.2,2.0,NAVY()); box(x,21.5,2.9,1.4,1.4,.9,mat("rw","#d9483b",.5),.06); curvy_roof(x,21.5,3.8,1.45,NAVY())
        for i in range(9): x=-9+i*2.25; lantern(x,19.6,3.3-.28*sin(i*pi/2+1),1.45); cone(x,19.75,1.8,.06,.06,3.9,WOOD())
    G=grp(city); C=[grp(cloud,*c) for c in ((-8,38,17,2.2),(9,40,19,2.6))]
    def up(t):
        up0(t,3.4,x=1.4*t,y=-1.6*t); G.location.x=-1.5-1.3*t; 
        for c in C: c.location.x=-.5*t
        w=K(t,(D-.2,0),(D+.05,1,"i")); w0=K(t,(-.05,1),(.2,0,"o")); c=ss(t/D)
        setcam((2.6-1.6*c,-22.5+1.5*c,2.7+.9*c),(.15+13*w-3.0*w0,0,4.35),39,None,.03*sin(1.5*t)+.05*w)
    return up
def s4b(s,D):
    up0,r,b=sail(pi+.62,5)
    def isle():
        g=mat("hal","#79c267",.85); ball(0,34,-1.6,1,g,(19,8,9.2),seg=72); cone(0,33.6,7.55,2.2,1.55,.5,mat("hal2","#5fae62",.85),bev=.12); cone(0,33.6,7.82,1.5,1.35,.12,mat("crat","#4a8f52",.9))
        for x,y,k in ((-9,29.5,3.2),(8.5,29,3.6),(13,31,2.8)): ball(x,y,-.6,1,mat("isl1","#5fae62",.8),(k*1.5,k,k*.95),seg=40)
        ball(0,26,-.35,1,mat("sand","#f3d79a",.85),(16,3.2,.95),seg=48); R=random.Random(2)
        for i in range(26): x=-12.5+i; box(x,23.6,.62+R.uniform(-.05,.05),R.uniform(.7,1.05),.6,R.uniform(.45,.7),mat("bas","#4b4f57",.9),.14)
        for i in range(9): tangerine(-11+i*2.75,25.0+(i%2)*.7,.45,1.55)
        for i in range(80): ball(R.uniform(-12,12),24.2+R.uniform(-.2,.5),.72+R.uniform(0,.25),.15,mat("canola","#ffd935",.6),seg=10)
        for x in (-5.6,5.9): box(x,27.5,1.6,1.9,1.4,1.4,W(),.08); cone(x,27.5,2.75,1.6,.1,.95,mat("rf","#ff8a4c",.5),bev=.04)
    G=grp(isle); C=[grp(cloud,*c) for c in ((-7,40,15.5,2.3),(8,42,17.5,2.0))]
    def up(t):
        up0(t,3.2,x=-1.5*t,y=-1.0*t); G.location.x=.8+1.2*t
        for c in C: c.location.x=.5*t
        w0=K(t,(-.05,1),(.24,0,"o")); c=ss(t/D)
        setcam((-7.6+1.6*c,-24.5+1.2*c,8.4-1.7*c),(-.45-14*w0,0,4.35-.1*c),38,None,-.02*sin(1.4*t)-.05*w0)
    return up

def s5(s,D):
    bg=deckbg(isl=(8,31,2.2,0),shp=(-7,26,-1.4,.6,-.5),cl=((-7,40,13,2.0),(6,42,16,2.4))); u=empty(); U=Unni(u,phone=False,R="point",L="open"); key((-3.2,-6.6,4.8),(0,0,2.4),330,4); S.camera.data.dof.use_dof=False
    ink=mat("ink","#15304f",.95); B=empty(0,.75,3.93); RT=(pi/2,0,0); hw=1.82; w=TL["w"]; f0,h0=w["flip"],w["holiday"]
    box(0,.06,0,hw*2+.16,.12,2.02,RED(),.09,B); box(0,-.01,-.02,hw*2-.02,.05,1.80,W(),.05,B); box(0,-.03,.72,hw*2-.02,.06,.36,RED(),.03,B)
    for x in (-1.45,1.45): cone(x,.1,-2.4,.055,.055,3.1,W(),par=B)
    for i in range(9): torus(-1.6+i*.4,-.03,.98,.075,.02,NAVY(),(0,pi/2,0),B)
    text("삼일절 연휴",0,-.075,.725,.29,W(),RT,B,.01); circ=[]
    for i,(d,n,m) in enumerate((("토","27","2월"),("일","28","2월"),("월","1","3월"))):
        x=-1.16+i*1.16; box(x,-.04,-.18,1.06,.03,1.30,mat("tile","#ffeecb",.6),.03,B); text(f"{m} {d}요일",x,-.066,.345,.19,ink,RT,B,.004); text(n,x,-.07,-.155,.45,ink,RT,B,.015)
        c=torus(x,-.10,-.155,.345,.04,mat("redc","#e5322d",.35,e=.25,coat=.4),(pi/2,0,0),B); circ.append(c)
        if i==2: text("삼일절",x,-.07,-.69,.2,mat("redc","#e5322d"),RT,B,.006)
        else: text("쉬는 날",x,-.07,-.69,.2,ink,RT,B,.004)
    P=empty(0,-.12,.93); P.parent=B; box(0,0,-.94,hw*2,.025,1.84,W(),.01,P); box(0,-.018,-.2,hw*2,.02,.36,NAVY(),.01,P); text("2월 26일 금요일",0,-.035,-.2,.27,W(),RT,P,.006); text("부산 도착",0,-.02,-1.02,.72,mat("redc","#e5322d"),RT,P,.015)
    yaw=lambda t:K(t,(0,-.35),(.3,.14,"b"),(f0,.05),(f0+.3,.3),(h0+.2,.05),(D,.16)); hop=lambda t:sum(.05*max(0,4*x*(1-x)) for x in [(t-(h0+.10))/.36,(t-(h0+.52))/.34] if 0<x<1)
    def up(t):
        bg(t); th=K(t,(f0-.12,.10),(f0-.02,.16),(f0+.42,-5.7,"i")); P.rotation_euler=(min(.0,th) if th>0 else th,0,0) if t>f0-.02 else (-.03*(1+sin(5*t)),0,0)
        B.location=(0,.75,3.93+.02*sin(2*t)); B.rotation_euler=(-.05+.05*math.exp(-4*max(0,t-f0-.35))*sin(14*(t-f0-.35)) if t>f0+.35 else -.05,.012*sin(1.7*t),0); show(P,t<f0+.40)
        for i,c in enumerate(circ): k=K(t,(h0+i*.17,.001),(h0+i*.17+.2,1,"b")); c.scale=(k,k,k); c.hide_render=k<.02
        h=hop(t); U.place((0,-.35,h),(0,0,yaw(t)),1.12,K(t,(h0-.1,0),(h0+.08,.09),(h0+.18,-.05),(h0+.40,0))+(.05 if 0<t-(h0+.47)<.05 else 0)-.12*h)
        o=talk(U,t,s,(.62,),happy=t>h0+.55,brow=K(t,(f0,.2),(f0+.2,1))); U.lean(.02*sin(2*t),-.05+.04*sin(2.6*t)); pit=K(t,(f0-.1,0),(f0+.15,-.16),(h0,-.1),(h0+.25,0)); U.head(pit-.06*o,.05+.07*sin(2.3*t),K(t,(f0-.1,0),(f0+.2,.12),(h0+.3,-.05)),.01*o); U.hair(t,yaw,hop)
        up1=K(t,(f0-.45,0),(f0-.12,1,"b")); U.reach(1,K(up1,(0,(.62,-.25,.70)),(1,(.80,-.12,1.50+.03*sin(9*t)))),fing=(.22,.0,1) if up1>.5 else (.3,-.3,.6),bend=(.6,.1,-.8))
        up2=K(t,(h0-.05,0),(h0+.2,1,"b")); U.reach(-1,K(up2,(0,REST),(1,(-.82,-.12,1.46+.05*sin(16*t)))),palm=(.2,-1,0) if up2>.5 else (.9,-.3,0),fing=(-.35,0,1) if up2>.5 else (-.25,-.25,-.8),bend=(-.6,.1,-.8))
        c=ss(t/D); l=(1.9-2.3*c,-10.6+.35*c,2.0+.5*c); setcam(l,(0,0,aim(l,(0,0),47,(0,-.35,2.92),838)),47)
    return up

def bigphone():
    p=empty(); box(0,0,0,4.16,.26,7.0,BLK(),.12,p); box(0,-.125,0,3.90,.03,6.72,mat("scr2","#4fb3dd",.4,e=.28),.01,p); box(0,-.15,3.18,.9,.03,.15,BLK(),.012,p)
    for x,z,r in ((-1.1,1.2,.5),(.9,-.2,.7),(-.6,-1.6,.6),(1.2,2.0,.35)): cone(x,-.139,z,r,r,.012,mat("scr3","#7fcdea",.4,e=.3),(pi/2,0,0),p)
    return p
def s6(s,D):
    bg=deckbg(isl=(-9,31,2.2,0),shp=None,cl=((-8,40,12,2.2),(9,42,15,2.4))); u=empty(); U=Unni(u,phone=True,L="open",R="hold"); key((3.0,-6.6,4.6),(0,0,2.4),330,4); S.camera.data.dof.use_dof=False; P=bigphone(); g0=.10; g1=.52; tip=TL["w"]["terms"]
    yaw=lambda t:K(t,(0,.1),(g0,.22),(g1,-.12,"b"),(tip-.1,.0),(tip+.25,-.2),(D,.05)); bob=lambda t:.03*sin(5*t)
    def up(t):
        bg(t); k=K(t,(g0,0),(g1,1,"b")); kk=max(.1,.1+.9*k); P.location=(.55*(1-k),-.65+1.75*k,1.5+1.55*k+.03*sin(1.9*t)*k); P.rotation_euler=(-.03,.10*(1-k)+.012*sin(1.5*t),.7*(1-k)+.05*sin(1.1*t+.6)); P.scale=(kk,)*3; show(P,t>=g0)
        U.place((0,-.45,0),(0,0,yaw(t)),1.12,K(t,(0,.0),(g0,.07),(g0+.18,-.06),(g1+.1,0))+.015*sin(6*t)); o=talk(U,t,s,(1.05,2.55),brow=K(t,(0,.3),(g1,1),(1.4,.2),(tip,.9))); U.lean(.0,.05*sin(2.1*t)); U.head(K(t,(0,.05),(g1,-.08),(1,.0))-.07*o,.06+.08*sin(2.2*t+1),K(t,(0,.1),(g1,-.1),(1.2,.08),(tip+.2,-.12)),.012*o); U.hair(t,yaw,bob)
        U.reach(1,K(t,(0,HOLD),(g0,(.52,-.46,.90)),(g0+.16,(.66,-.40,1.30),"o"),(g1+.35,(.60,-.42,1.0))),fing=(0,0,1),bend=(.6,.2,-.7))
        up2=K(t,(g1-.2,0),(g1+.12,1,"b"),(tip-.15,1),(tip+.1,.55),(tip+.35,1,"b")); U.reach(-1,K(up2,(0,REST),(1,(-.84,-.14,1.40+.03*sin(8*t)))),palm=(.1,-1,.35) if up2>.4 else (.9,-.3,0),fing=(-.45,-.05,1) if up2>.4 else (-.25,-.25,-.8),bend=(-.6,.1,-.8))
        c=ss(t/D); z=K(t,(0,1),(.12,1),(g1+.28,0)); l=(-1.5+2.9*c+1.9*z,-10.7+.6*c+3.6*z,2.15+.35*c-.35*z); setcam(l,(.08*z,0,aim(l,(.08*z,0),47,(0,-.45,2.92),835-190*z)),47,None,.012*sin(1.3*t))
    return up

def s7(s,D):
    bg,U=lounge(True); key((2.6,-4.8,4.4),(-.4,.6,1.7),190); R=TL["w"]; p0=.12
    pill=grp(lambda:(box(0,0,0,.72,.5,.26,mat("cush","#ff7f6e",.7),.12),)); pill.rotation_euler=(-.9,0,0)
    yaw=lambda t:K(t,(0,.1),(.25,-.36),(.75,-.32),(1.05,.12),(D,.02)); bump=lambda t:max(0,1-abs(((t-p0)*3.4)%1-.0)*5) if p0<t<p0+1.35 else 0
    def up(t):
        bg(t,-.4); reclined(U,.014*sin(2.4*t)); o=talk(U,t,s,(.95,),happy=t>1.18,brow=K(t,(0,.2),(.9,1),(1.3,.6))); U.lean(0,K(t,(0,0),(.25,-.10),(1,-.04))); U.head(.48-.07*o,K(t,(0,.05),(.3,-.10),(1.0,.16)),yaw(t),.012*o); U.hair(t,yaw,lambda q:.025*sin(5*q))
        x=(t-p0)*3.4; a=.5-.5*cos(2*pi*x) if 0<x<5 else K(t,(0,1),(p0,0)) if x<=0 else 1; hz=.93+.36*a; H=U.loc((-1.02,-.02,hz)); U.reach(-1,tuple(H),palm=tuple((U.M.inverted().to_3x3()@Vector((0,-.25,-1)))),fing=tuple((U.M.inverted().to_3x3()@Vector((-1,-.15,.15+.35*a)))),bend=(-.5,-.6,.35)); U.reach(1,(.36,-.44,.66),palm=(0,.2,-1),fing=(-.8,-.3,.12),bend=(.8,.2,-.3))
        q=max(0,1-a*3) if 0<x<5 else 0; pill.location=(-1.42,.06,.80); pill.scale=(1+.06*q,1+.06*q,1-.22*q)
        c=ss(t/D); l=(1.7-1.2*c,-7.3+.45*c,3.1+.1*c); setcam(l,(-.56,.45,aim(l,(-.56,.45),41.5,(0,1.9,2.88),655)),41.5,7.8,-.015*sin(1.3*t))
    return up

def s8(s,D):
    bg=deckbg(isl=(-8,31,2.0,0),shp=(7,27,-1.4,.62,3.5),cl=((-6,40,12,2.0),(8,42,15,2.4))); u=empty(); U=Unni(u,phone=True,L="point",R="hold"); key((-2.6,-4.8,3.8),(0,0,1.5),180); S.camera.data.dof.use_dof=True; S.camera.data.dof.aperture_fstop=3.2; w=TL["w"]; f,c0,sd=w["follow"],w["comment"],w["send"]
    yaw=lambda t:K(t,(0,-.22),(.22,.08,"b"),(c0-.1,.04),(c0+.2,-.16),(sd-.1,-.1),(sd+.2,.14,"b"),(D,.0)); hop=lambda t:.10*max(0,4*((t-sd)/.32)*(1-(t-sd)/.32)) if 0<t-sd<.32 else 0
    def up(t):
        bg(t); U.place((0,-.2,hop(t)),(0,0,yaw(t)),1.12,K(t,(0,.05),(.15,-.02),(.3,0),(sd-.12,0),(sd-.01,.07),(sd+.1,-.05),(sd+.35,0))); o=talk(U,t,s,(.35,2.0),brow=K(t,(0,.8),(.5,.2),(c0,.9),(sd,1)))
        U.lean(.02*sin(2*t),.03*sin(2.4*t)); U.head(-.03-.07*o,.06+.07*sin(2.1*t),K(t,(0,.1),(.4,-.05),(c0+.2,.1),(sd+.2,-.05)),.012*o); U.hair(t,yaw,hop)
        tap=max(0,1-abs(t-f)/.10)+max(0,1-abs(t-sd+.12)/.10); a=K(t,(0,.7),(.16,1,"b"),(c0+.75,1),(c0+1.0,.86),(sd+.1,1)); U.reach(-1,(-.80*a-.02,-.22,1.40*a+.09*tap+.02*sin(7*t)),fing=(.12+.1*sin(4*t),-.05,1),bend=(-.6,.05,-.8))
        k=K(t,(c0-.1,0),(c0+.15,1),(sd+.9,1)); U.reach(1,(.57,-.52,1.02+.05*k+.02*sin(5*t)),fing=(-.04,0,1),bend=(.6,.2,-.7))
        c=ss(t/D); l=(1.75-1.2*c,-7.35+.3*c,1.85+.15*c); setcam(l,(.02,0,aim(l,(.02,0),45,(0,-.2,2.92),706)),45,7.1,.012*sin(1.2*t))
    return up

def s9(s,D):
    bg=deckbg(isl=None,shp=None,cl=((-7,40,15,2.0),(8,42,18,2.4))); up_,r,b=None,empty(-1.5,17,-1.3),None; b=empty(); b.parent=r; ship(b); fo=Foam(r,150,7); r.rotation_euler=(0,0,-.35); r.scale=(.92,)*3
    u=empty(); U=Unni(u,phone=True); key((-3.2,-6.6,4.6),(0,0,2.0),330,4); S.camera.data.dof.use_dof=False
    yaw=lambda t:K(t,(0,.5),(.25,-.08,"b"),(.9,.1),(1.6,-.06),(D,.06)); hop=lambda t:.24*sum(max(0,4*x*(1-x)) for x in [(t-.10)/.36,(t-.52)/.32] if 0<x<1)
    def up(t):
        bg(t); r.location=(-.9+1.0*t,17-.36*t,-1.3); b.location=(0,0,.1*sin(1.9*t)); b.rotation_euler=(.02*sin(1.5*t),-.015+.03*sin(1.9*t+.9),0); fo.up(t,2.8)
        h=hop(t); U.place((.55,-.6,h),(0,.03*sin(4*t),yaw(t)),1.12,K(t,(0,.07),(.12,-.05),(.4,.02),(.46,.07),(.56,-.04),(.84,.05),(1.0,0))); o=talk(U,t,s,(1.75,),happy=.95<t<1.45,brow=1,base=K(t,(.8,0),(1.0,.5))); U.lean(0,.05*sin(2*pi*1.2*t)); U.head(-.04-.05*o,.06+.08*sin(2*pi*.8*t),0,.01*o); U.hair(t,yaw,hop)
        wave_arm(U,t,K(t,(0,.4),(.3,1)),2.5,.42); U.reach(1,(HOLD[0],HOLD[1],HOLD[2]+.03*sin(4*t)),fing=(0,0,1),bend=(.6,.2,-.7)); c=ss(t/D); l=(-.9+.9*c,-9.9+.7*c,2.5); setcam(l,(.2,0,aim(l,(.2,0),47,(.55,-.6,2.92),812)),47)
    return up
SHOTS=[("l1",s1),("l2",s2),("l3",s3),("l4a",s4a),("l4b",s4b),("l5",s5),("l6",s6),("l7",s7),("l8",s8),("tag",s9)]
