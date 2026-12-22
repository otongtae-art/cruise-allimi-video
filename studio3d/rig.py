# 움직이는 알리미 언니 + 바다·물거품·카메라 도구. 생김새는 world.py(대표 승인)의 부품을 그대로 쓰고 관절만 나눈다.
import bpy, bmesh, math, json, os, sys, random
import numpy as np
from mathutils import Vector, Matrix, Euler
_src=open(os.path.join(HERE,"world.py"),encoding="utf-8").read(); _a,_b=_src.split("\nS.world=",1)
exec(compile(_a,"world.py","exec"),globals()); exec(compile("S.world="+_b.split("\nif WHICH==",1)[0],"world-sky","exec"),globals())
pi=math.pi; sin=math.sin; cos=math.cos
def ss(x): x=max(0,min(1,x)); return x*x*(3-2*x)
def K(t,*ks):
    # (시각, 값[, 방식]) 사이를 부드럽게. 방식: s 부드럽게, b 살짝 넘쳤다 돌아옴, l 고르게, i 점점 빠르게, o 점점 느리게
    if t<=ks[0][0]: return ks[0][1]
    for a,b in zip(ks,ks[1:]):
        if t<=b[0]:
            x=(t-a[0])/max(1e-6,b[0]-a[0]); m=b[2] if len(b)>2 else "s"
            x={"s":lambda:x*x*(3-2*x),"l":lambda:x,"i":lambda:x*x,"o":lambda:1-(1-x)**2,"b":lambda:1+2.7*(x-1)**3+1.7*(x-1)**2}[m]()
            va,vb=a[1],b[1]
            return tuple(p+(q-p)*x for p,q in zip(va,vb)) if isinstance(va,tuple) else va+(vb-va)*x
    return ks[-1][1]
def lag(f,t,w=13,z=.32,T=1.1):
    # 용수철: f 를 늦게 따라가는 값(묶은 머리·스카프). 조각마다 따로 뽑아도 같은 값
    n=132; dt=T/n; x=f(t-T); v=0
    for i in range(n): a=w*w*(f(t-T+(i+1)*dt)-x)-2*z*w*v; v+=a*dt; x+=v*dt
    return x
def grp(fn,*a,**k):
    pre=set(S.collection.objects); fn(*a,**k); e=empty()
    for o in set(S.collection.objects)-pre-{e}:
        if o.parent is None: o.parent=e
    return e
def show(o,on):
    for x in [o,*o.children_recursive]: x.hide_render=not on

class Sea:
    def __init__(s,amp=.13,z=0):
        s.amp=amp; sea(amp,z); s.o=bpy.context.object; n=len(s.o.data.vertices); s.c=np.empty(n*3,np.float32); s.o.data.vertices.foreach_get("co",s.c); s.c=s.c.reshape(-1,3); s.X=s.c[:,0].copy(); s.Y=s.c[:,1].copy()
    def h(s,x,y,t):
        return s.amp*(np.sin(x*.9+y*.35+1.5*t)+.7*np.sin(y*1.15-x*.4+1+1.2*t)+.35*np.sin(x*2.3+y*1.9+2.1*t)+.22*np.sin(y*3.4-x*1.2+2.6*t))
    def up(s,t,ox=0,oy=0):
        s.c[:,2]=s.h(s.X+ox,s.Y+oy,t); s.o.data.vertices.foreach_set("co",s.c.ravel()); s.o.data.update()

_fm=None
def foamball():
    global _fm
    if _fm is None: ball(0,0,-50,1,mat("foam","#f4fdff",.8,e=.15),seg=14); _fm=bpy.context.object.data
    o=bpy.data.objects.new("f",_fm); S.collection.objects.link(o); return o
class Foam:
    # 뱃전에서 생겨 뒤로 흘러가고, 배 뒤로 퍼지며 사라지는 물거품
    def __init__(s,par,n=230,seed=3):
        R=random.Random(seed); s.f=[]
        for i in range(n): o=foamball(); o.parent=par; s.f.append((o,R.random(),R.choice((-1,1)),R.uniform(-.04,.24),R.uniform(.09,.24),R.uniform(-.04,.09),R.random()))
    def up(s,t,v=2.6):
        for o,p,sd,j,r,z,q in s.f:
            d=(p*18+v*t)%18; x=5.9-d
            w=1.6 if x<3 else max(.06,1.6-(x-3)*.53)
            if x<-5.5: k=(-5.5-x)/6.6; w=1.35*(1-.25*k)+.9*k*q*1.6-(q-.3)*1.2*(1-k)*.6; r2=r*(1.25-1.2*k)
            else: r2=r*min(1,.35+d*.45)
            r2*=1+.12*sin(7*t+p*40)
            o.location=(x,sd*(w+j),z+.05*sin(5*t+p*30)); o.scale=(1.35*r2,r2,.5*r2) if r2>.012 else (1e-4,)*3
class Puff:
    # 굴뚝 김: n 개 구름 덩어리가 t0 부터 차례로 피어오름
    def __init__(s,par,at,n=16): s.at=at; s.b=[ball(0,0,0,1,mat("cloud","#fff5ea",.9,e=.12),par=par,seg=20) for _ in range(n)]; R=random.Random(5); s.j=[(R.uniform(-1,1),R.uniform(-1,1),R.uniform(.7,1.2)) for _ in range(n)]
    def up(s,t,t0,dur=.75,wind=-1.3):
        for i,(b,j) in enumerate(zip(s.b,s.j)):
            a=t-t0-i*dur/len(s.b)
            if a<=0 or a>1.7: b.scale=(1e-4,)*3; continue
            k=a/1.7; r=j[2]*.62*(1-(1-min(1,k*2.2))**2)*(1-max(0,k-.55)/.45)+1e-4
            b.location=(s.at[0]+wind*a+j[0]*.25*k,s.at[1]+j[1]*.4*k,s.at[2]+2.1*(1-(1-k)**2)+.1); b.scale=(r,)*3

def blob(pieces,m,vox=.0105,sm=5):
    # 동그라미들을 이어 붙여 말랑한 점토 한 덩어리로(손)
    bm=bmesh.new()
    for x,y,z,r,s in pieces: bmesh.ops.create_icosphere(bm,subdivisions=3,radius=r,matrix=Matrix.Translation((x,y,z))@Matrix.Diagonal((*s,1)))
    me=bpy.data.meshes.new("hand"); bm.to_mesh(me); o=bpy.data.objects.new("hand",me); S.collection.objects.link(o)
    d=o.modifiers.new("r","REMESH"); d.mode="VOXEL"; d.voxel_size=vox; d.use_smooth_shade=True; d=o.modifiers.new("s","SMOOTH"); d.factor=.5; d.iterations=sm; me.materials.append(m); return o
def cap(pts,r0,r1=None):
    r1=r1 or r0; out=[]; P=[Vector(p) for p in pts]; L=[(b-a).length for a,b in zip(P,P[1:])]; T=sum(L); n=max(4,int(T/(r0*.35)))
    for i in range(n+1):
        d=T*i/n; k=0
        while k<len(L)-1 and d>L[k]: d-=L[k]; k+=1
        p=P[k].lerp(P[k+1],min(1,d/L[k])); r=r0+(r1-r0)*i/n; out.append((*p,r,(1,1,1)))
    return out
def hand(kind,sd):
    # 손바닥 쪽 = -y, 손가락 = +z, 엄지 = sd 쪽
    f=lambda x:x*sd
    if kind=="open":
        P=[(0,0,-.005,.098,(1,.62,1.05)),(0,0,.045,.092,(1.02,.58,.8))]
        for x,l,a in ((.066,.135,.17),(.024,.165,.05),(-.02,.155,-.06),(-.062,.115,-.2)): P+=cap([(f(x),0,.07),(f(x+sin(a)*l*.5),-.004,.07+cos(a)*l*.55),(f(x+sin(a)*l),-.018,.07+cos(a)*l)],.0315,.028)
        P+=cap([(f(.055),-.005,-.03),(f(.118),-.02,.012),(f(.152),-.03,.075)],.038,.031)
    elif kind=="hold":
        P=[(0,0,0,.1,(1,.72,1.1))]
        for z in (.095,.035,-.025,-.082): P+=cap([(f(-.05),-.02,z),(f(-.185),-.075,z),(f(-.2),-.15,z),(f(-.135),-.178,z)],.031,.028)
        P+=cap([(f(.05),-.02,-.02),(f(.185),-.085,.02),(f(.2),-.155,.055),(f(.13),-.182,.085)],.036,.031)
    else:
        P=[(0,0,0,.098,(1,.8,1))]+cap([(f(.048),0,.05),(f(.05),-.012,.15),(f(.046),-.022,.245)],.034,.029)
        for x in (.005,-.036,-.074): P+=cap([(f(x),-.02,.07),(f(x),-.085,.055),(f(x),-.088,-.005)],.031,.03)
        P+=cap([(f(.07),-.03,-.03),(f(.06),-.1,.015),(f(-.005),-.118,.025)],.034,.03)
    return blob(P,SKIN())

class Unni:
    def __init__(s,par,phone=True,L="open",R="hold"):
        s.u=par; b=s.b=empty(); b.parent=par
        cone(0,0,.62,.5,.24,1.15,NAVY(),par=b,bev=.08); s.hem=torus(0,0,.1,.5,.045,YEL(),par=b)
        for z in (.45,.68,.9): ball(0,-.44+(z-.45)*.24,z,.042,YEL(),par=b,seg=20)
        torus(0,0,1.17,.23,.085,RED(),par=b); s.sc=[]
        for d in (-1,1):
            p=empty(0,-.3,1.1); p.parent=b; o=ball(.1*d,.01,-.02,.12,RED(),(1.1,.45,.7),p,24); o.rotation_euler=(0,.5*d,0); s.sc.append((p,d))
        ball(0,-.33,1.1,.055,RED(),par=b,seg=20)
        h=s.h=empty(0,0,1.78); h.parent=b
        ball(0,0,0,.6,SKIN(),(1,.93,.95),h,64); ball(0,.1,.06,.64,HAIR(),(1.03,.95,1.0),h,64)
        for x0,x1,z1 in ((.16,-.5,-.02),(.16,-.36,.13),(.16,-.18,.2),(.16,.04,.23),(.18,.28,.2),(.2,.44,.1),(.22,.54,-.04)):
            y1=-math.sqrt(max(.02,.335-x1*x1*.93-(z1*z1)*.6)); c=tube([(x0,-.3,.56),((x0+x1)/2*1.02,y1*.93-.05,.41),(x1,y1-.035,z1)],.125,HAIR(),h); sp=c.data.splines[0].bezier_points; sp[0].radius=1.1; sp[1].radius=1.0; sp[2].radius=.04
        s.side=[]
        for d in (-1,1):
            q=[(.52*d,-.14,.2),(.6*d,-.17,-.12),(.555*d,-.2,-.46)]; c=tube(q,.085,HAIR(),h); c.data.splines[0].bezier_points[2].radius=.04; s.side.append((c.data.splines[0].bezier_points,q))
        s.pt=[(.42,.36,.1),(.86,.3,.08),(.98,.2,-.42),(.8,.1,-.86)]; c=tube(s.pt,.2,HAIR(),h); s.pony=c.data.splines[0].bezier_points
        for i,r in enumerate((.7,1.05,1.0,.15)): s.pony[i].radius=r
        ball(.6,.33,.13,.13,RED(),(.7,1,1),h,24)
        s.eye=[]; s.happy=[]; s.brow=[]
        for d in (-1,1):
            ball(.61*d,-.2,-.3,.035,YEL(),par=h,seg=16)
            e=empty(.2*d,-.515,-.1); e.parent=h; X,Y,Z=.2*d,-.515,-.1
            ball(0,0,0,.108,BLK(),(.82,.42,1.22),e,32); ball(-.025,-.047,-.05,.02,mat("spark2","#ffffff",.2,e=.7),par=e,seg=16); ball(.032,-.051,.055,.034,mat("spark","#ffffff",.2,e=1.5),par=e,seg=16)
            tube([(x*d-X,y-Y,z-Z) for x,y,z in ((.12,-.552,.012),(.19,-.553,.038),(.27,-.53,.012),(.325,-.5,-.035))],.015,BLK(),e); s.eye.append(e)
            s.brow.append(tube([(.13*d,-.56,.135),(.21*d,-.548,.145),(.3*d,-.51,.1)],.012,HAIR(),h))
            s.happy.append(tube([(.105*d,-.566,-.125),(.2*d,-.562,-.045),(.3*d,-.522,-.125)],.02,BLK(),h))
            ball(.36*d,-.43,-.27,.085,mat("cheek","#ff8f86",.6),(1,.3,.65),h,24)
        bm=bmesh.new(); N=s.N=24; bm.faces.new([bm.verts.new(p) for p in s.mv(1,1)]); me=bpy.data.meshes.new("m"); bm.to_mesh(me); s.m=bpy.data.objects.new("m",me); S.collection.objects.link(s.m); fin(s.m,mat("mouth","#a5282c",.5),h,False)
        s.tg=ball(0,-.497,-.352,.045,mat("tongue","#ff8a84",.5),(1.25,.3,.6),h,24); ball(0,-.6,-.2,.02,SKIN(),par=h,seg=16)
        cone(-.06,.02,.72,.36,.45,.2,W(),(.1,-.14,0),h,.07); cone(-.06,0,.61,.37,.37,.1,NAVY(),(.1,-.14,0),h); ball(-.06,-.33,.565,.27,NAVY(),(1.1,.62,.13),h); ball(-.05,-.375,.66,.06,YEL(),par=h,seg=20)
        s.arm={}; s.hd={}
        for d,k in ((-1,L),(1,R)):
            c=tube([(.27*d,0,.98),(.55*d,-.1,.8),(.6*d,-.3,.9)],.1,NAVY(),b); q=empty(); q.parent=b; q.rotation_mode="QUATERNION"; hand(k,-d).parent=q; s.arm[d]=c.data.splines[0].bezier_points; s.arm[d][2].radius=.74; s.hd[d]=q
        s.ph=None
        if phone:
            p=s.ph=empty(-.02,-.122,.19); p.parent=s.hd[1]; p.rotation_euler=(0,.05,0)
            box(0,0,0,.36,.05,.66,BLK(),.05,p); box(0,-.027,0,.32,.012,.6,mat("scr","#fff8ee",.3,e=.7),.03,p); box(0,-.038,.08,.2,.012,.2,mat("badge","#e0322f",.4,e=.5),.03,p); text("알",0,-.048,.08,.15,mat("tw","#ffffff",.4,e=1.2),(pi/2,0,0),p,.003)
    def mv(s,o,w):
        # 입 모양: o 벌어짐(0 = 다문 웃음), w 너비. 얼굴 곡면 위에 붙인다
        N=24; W0=.115*w; dn=.016+.036*(1-o); dep=.115*o+.062*(1-o)+.004
        P=[(-W0+2*W0*i/N,-.275-dn*sin(pi*i/N)) for i in range(N+1)]+[(W0*cos(a),-.275-dep*sin(a)) for a in [pi*i/N for i in range(1,N)]]
        return [(x,-math.sqrt(max(0,1-(x/.6)**2-(z/.57)**2))*.558-.0065,z) for x,z in P]
    def place(s,loc,rot=(0,0,0),k=1.12,sq=0):
        # sq>0 눌림, <0 늘어남
        s.u.location=loc; s.u.rotation_euler=rot; s.u.scale=(k*(1+sq*.5),k*(1+sq*.5),k*(1-sq)); s.M=Matrix.LocRotScale(Vector(loc),Euler(rot),Vector(s.u.scale))
    def loc(s,p): return s.M.inverted()@Vector(p)
    def lean(s,x,y): s.b.rotation_euler=(x,y,0)
    def reach(s,d,H,palm=(0,-1,0),fing=None,bend=None,L=.82):
        A=Vector((.27*d,0,.98)); H=Vector(H); D=H-A; n=D.length; B=Vector(bend or (.5*d,.15,-.8)).normalized(); B=(B-D*(B.dot(D)/max(1e-6,n*n))); B=B.normalized() if B.length>1e-4 else Vector((0,0,-1))
        E=(A+H)/2+B*math.sqrt(max(.0009,(L/2)**2-(n/2)**2))*.8; F=(H-E).normalized() if fing is None else Vector(fing).normalized()
        a=s.arm[d]; a[0].co=A; a[1].co=E; a[2].co=H-F*.02
        y=-Vector(palm); y=(y-F*y.dot(F)).normalized(); x=y.cross(F); q=s.hd[d]; q.location=H+F*.03; q.rotation_quaternion=Matrix((x,y,F)).transposed().to_quaternion()
    def face(s,open_,wide,blink=0,happy=False,brow=0):
        co=np.array(s.mv(open_,wide),np.float32); s.m.data.vertices.foreach_set("co",co.ravel()); s.m.data.update()
        s.tg.hide_render=open_<.42; zt=-.275-.115*open_+.036; s.tg.location=(0,-math.sqrt(max(0,1-(zt/.57)**2))*.558+.004,zt); s.tg.scale=(1.25*min(1,wide),.3,.62*open_)
        for e,h in zip(s.eye,s.happy): show(e,not happy); h.hide_render=not happy; e.scale=(1+.08*blink,1,max(.12,1-blink)); [setattr(c,"hide_render",blink>.55 or happy) for c in e.children[1:3]]
        for b in s.brow: b.location=(0,-.004*brow,.035*brow-.02*blink)
    def head(s,x=0,y=.07,z=0,dz=0): s.h.rotation_euler=(x,y,z); s.h.location=(0,0,1.78+dz)
    def hair(s,t,yaw,bob):
        # yaw(t): 몸+고개 도는 각, bob(t): 위아래. 늦게 따라오는 차이만큼 머리 끝·스카프가 흔들림
        d=max(-.42,min(.42,lag(yaw,t)-yaw(t)))+.035*sin(2.3*t); v=max(-.3,min(.3,(lag(bob,t,11,.28)-bob(t))*1.6))+.02*sin(3.1*t+1)
        for p,q,w in zip(s.pony,s.pt,(0,.1,.55,1)): a=d*w; c,n=cos(a),sin(a); p.co=(q[0]*c-q[1]*n,q[0]*n+q[1]*c,q[2]+v*w)
        for bp,q in s.side:
            for p,r,w in zip(bp,q,(0,.12,.32)): a=d*w; c,n=cos(a),sin(a); p.co=(r[0]*c-r[1]*n,r[0]*n+r[1]*c,r[2]+v*w*.3)
        for p,k in s.sc: p.rotation_euler=(-.2*v,k*(.5*v)+.45*d,.35*d)
def blinks(t,at): return max([0]+[1-abs((t-b)/.075) if abs(t-b)<.075 else 0 for b in at])**.6

def rails(x0=-8,x1=8,ring=True):
    n=int((x1-x0)/.55)
    for i in range(n+1): box(x0+i*.55,-2,-.06,.52,13,.1,WOOD(),.02)
    c=(x0+x1)/2; box(c,2.3,1.12,x1-x0,.13,.1,WOOD(),.04); box(c,2.3,.16,x1-x0,.08,.06,W(),.02)
    for i in range(int((x1-x0)/.3)+1): cone(x0+i*.3,2.3,.62,.028,.028,.95,W())
    if ring:
        torus(1.55,2.18,.62,.36,.11,W(),(pi/2,0,0))
        for a in range(4): ball(1.55+.36*cos(a*pi/2+.78),2.17,.62+.36*sin(a*pi/2+.78),.135,RED(),(1,.95,1),seg=24)
def aim(loc,xy,lens,P,px,lo=-2,hi=9):
    # 점 P(모자 꼭대기 등)가 화면 세로 px 자리에 오도록 카메라가 볼 높이를 찾는다
    P,L=Vector(P),Vector(loc)
    for _ in range(40):
        z=(lo+hi)/2; q=(Vector((*xy,z))-L).to_track_quat("-Z","Y").to_matrix().transposed()@(P-L); y=960-(q.y/-q.z)*lens/36*1920
        if y<px: lo=z
        else: hi=z
    return z
def blanket(y0=-1.24,y1=-.18):
    # 무릎 덮은 담요: 발치는 낮고 허리 쪽은 높은 둥근 언덕, 가로 줄무늬
    N,Mx=66,40; bm=bmesh.new(); R=[]
    for i in range(N+1):
        y=y0+(y1-y0)*i/N; h=K(y,(y0,.03),(y0+.07,.24,"o"),(-1.0,.52),(-.80,1.0),(-.5,1.11),(y1,1.2)); a=K(y,(y0,.50),(y0+.10,.60,"o"),(-.5,.68),(y1,.60)); w=.012*sin(y*21)
        R.append([bm.verts.new((a*(1 if u>0 else -1)*abs(u)**.62,y,.50+(h+w)*max(0,1-abs(u)**3)**.55)) for u in [cos(pi-pi*j/Mx) for j in range(Mx+1)]])
    for i,(p,q) in enumerate(zip(R,R[1:])):
        for j in range(Mx): f=bm.faces.new((p[j],p[j+1],q[j+1],q[j])); f.smooth=True; f.material_index=1 if (i//6)%2 else 0
    bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new("bl"); bm.to_mesh(me); o=bpy.data.objects.new("bl",me); S.collection.objects.link(o); me.materials.append(mat("blank","#ffd15c",.75)); me.materials.append(mat("blank2","#fff6e4",.75)); return o
def key(loc,tgt,en=170,size=3,col=(1,.9,.8)):
    l=bpy.data.lights.new("k","AREA"); l.energy=en; l.size=size; l.color=col; o=bpy.data.objects.new("k",l); o.location=loc; o.rotation_euler=(Vector(tgt)-o.location).to_track_quat("-Z","Y").to_euler(); S.collection.objects.link(o); return o
def setcam(loc,tgt,lens,foc=None,roll=0):
    o=S.camera; o.location=loc; q=(Vector(tgt)-Vector(loc)).to_track_quat("-Z","Y"); o.rotation_euler=(q@Euler((0,0,roll)).to_quaternion()).to_euler(); o.data.lens=lens
    if foc: o.data.dof.focus_distance=foc
def bed(par,x=0,a=.9):
    # 선베드(등받이 각 a): 앉는 판 + 등받이 + 다리, 줄무늬 방석
    g=empty(x,0,0); g.parent=par; mint=mat("mint","#5cc9b0",.4)
    box(0,-.45,.42,1.16,1.5,.09,WOOD(),.03,g); box(0,-.45,.49,1.08,1.42,.1,W(),.045,g)
    for i in (-1,0,1): box(i*.36,-.45,.545,.13,1.4,.012,mint,.005,g)
    b=empty(0,.24,.46); b.parent=g; b.rotation_euler=(-a,0,0); box(0,.06,1.12,1.16,.09,2.2,WOOD(),.03,b); box(0,-.01,1.12,1.08,.1,2.12,W(),.045,b)
    for i in (-1,0,1): box(i*.36,-.064,1.12,.13,.012,2.1,mint,.005,b)
    for sx in (-1,1):
        for y in (-1.1,.15): box(sx*.5,y,.2,.08,.08,.42,WOOD(),.02,g)
        box(sx*.5,1.55,.62,.07,.07,1.25,WOOD(),.02,g)
    return g
def clockset():
    c=empty(); cone(0,0,0,.27,.27,.18,RED(),(pi/2,0,0),c,.04); cone(0,-.095,0,.22,.22,.02,W(),(pi/2,0,0),c); torus(0,-.09,0,.245,.03,YEL(),(pi/2,0,0),c)
    for d in (-1,1): o=ball(.17*d,0,.28,.105,YEL(),(1,1,.75),c,24); o.rotation_euler=(0,.55*d,0); box(.14*d,0,-.28,.05,.06,.1,NAVY(),.02,c)
    box(0,0,.35,.05,.05,.1,NAVY(),.02,c)
    for a,l in ((0,.17),(-pi*5/6,.11)): o=box(sin(a)*l/2,-.112,cos(a)*l/2,.028,.012,l,NAVY(),.005,c); o.rotation_euler=(0,a,0)
    for i in range(12): a=i*pi/6; ball(sin(a)*.185,-.107,cos(a)*.185,.013 if i%3 else .021,NAVY(),par=c,seg=12)
    return c
