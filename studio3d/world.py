# 크루즈알리미 3D 세계 견본: 장난감 같은 유람선 + 알리미 언니. 특정 배가 아닌 우리 그림.
import bpy, bmesh, math, random, sys, os
from mathutils import Vector
HERE=os.path.dirname(os.path.abspath(__file__)); WHICH=sys.argv[-1]; random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
M={}
def mat(n,c,r=.45,e=0,coat=0,sss=0):
    if n in M: return M[n]
    m=bpy.data.materials.new(n); m.use_nodes=True
    b=next(x for x in m.node_tree.nodes if x.type=="BSDF_PRINCIPLED")
    c=tuple(((int(c[i:i+2],16)/255)**2.2) for i in (1,3,5))+(1,)
    b.inputs["Base Color"].default_value=c; b.inputs["Roughness"].default_value=r
    if e: b.inputs["Emission Color"].default_value=c; b.inputs["Emission Strength"].default_value=e
    if coat: b.inputs["Coat Weight"].default_value=coat
    if sss: b.inputs["Subsurface Weight"].default_value=sss; b.inputs["Subsurface Radius"].default_value=(.2,.08,.05)
    M[n]=m; return m
W=lambda:mat("white","#fff8ee",.35,coat=.3); NAVY=lambda:mat("navy","#1d3f63",.35,coat=.4); RED=lambda:mat("red","#e0322f",.35,coat=.4)
YEL=lambda:mat("yel","#ffc62e",.4); SKIN=lambda:mat("skin","#ffc79c",.5,sss=.08); HAIR=lambda:mat("hair","#3a2320",.38); WOOD=lambda:mat("wood","#d59a5f",.55); GL=lambda:mat("glass","#ffd98a",.25,e=.9); BLU=lambda:mat("bluew","#3b7ea6",.12,coat=.5); BLK=lambda:mat("blk","#1b1512",.2,coat=.6)
def fin(o,m,par=None,smooth=True):
    o.data.materials.clear(); o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    if par: o.parent=par
    return o
def box(x,y,z,sx,sy,sz,m,bev=.06,par=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z)); o=bpy.context.object; o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev: d=o.modifiers.new("b","BEVEL"); d.width=min(bev,sx*.45,sy*.45,sz*.45); d.segments=4
    return fin(o,m,par,bool(bev))
def ball(x,y,z,r,m,s=(1,1,1),par=None,seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,radius=r,location=(x,y,z)); o=bpy.context.object; o.scale=s; return fin(o,m,par)
def cone(x,y,z,r1,r2,h,m,rot=(0,0,0),par=None,bev=0):
    bpy.ops.mesh.primitive_cone_add(vertices=64,radius1=r1,radius2=r2,depth=h,location=(x,y,z),rotation=rot); o=bpy.context.object
    if bev: d=o.modifiers.new("b","BEVEL"); d.width=bev; d.segments=4; d.limit_method="ANGLE"
    fin(o,m,par); d=o.modifiers.new("n","WEIGHTED_NORMAL"); return o
def torus(x,y,z,R,r,m,rot=(0,0,0),par=None,s=(1,1,1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=64,minor_segments=16,location=(x,y,z),rotation=rot); o=bpy.context.object; o.scale=s; return fin(o,m,par)
def tube(pts,r,m,par=None):
    c=bpy.data.curves.new("t","CURVE"); c.dimensions="3D"; c.bevel_depth=r; c.bevel_resolution=6; c.resolution_u=16; c.use_fill_caps=True
    s=c.splines.new("BEZIER"); s.bezier_points.add(len(pts)-1)
    for p,q in zip(s.bezier_points,pts): p.co=q; p.handle_left_type=p.handle_right_type="AUTO"
    o=bpy.data.objects.new("t",c); S.collection.objects.link(o); c.materials.append(m)
    if par: o.parent=par
    return o
def text(t,x,y,z,size,m,rot,par=None,ext=.01):
    c=bpy.data.curves.new("x","FONT"); c.body=t; c.size=size; c.extrude=ext; c.align_x="CENTER"; c.align_y="CENTER"; c.font=bpy.data.fonts.load(os.path.join(HERE,"BlackHanSans-Regular.ttf")); c.materials.append(m)
    o=bpy.data.objects.new("x",c); o.location=(x,y,z); o.rotation_euler=rot; S.collection.objects.link(o)
    if par: o.parent=par
    return o
def empty(x=0,y=0,z=0):
    o=bpy.data.objects.new("e",None); o.location=(x,y,z); S.collection.objects.link(o); return o

def sea(amp=.13,z=0):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=420,y_subdivisions=420,size=110,location=(0,22,z)); o=bpy.context.object
    for v in o.data.vertices:
        x,y=v.co.x,v.co.y; v.co.z=amp*(math.sin(x*.9+y*.35)+.7*math.sin(y*1.15-x*.4+1)+.35*math.sin(x*2.3+y*1.9)+.22*math.sin(y*3.4-x*1.2))
    fin(o,mat("sea","#0b86b8",.14,coat=.4))
def cloud(x,y,z,k):
    for i in range(9): ball(x+random.uniform(-1.6,1.6)*k,y+random.uniform(-.5,.5)*k,z+random.uniform(-.1,.55)*k,k*random.uniform(.5,.95),mat("cloud","#fff5ea",.9,e=.12),seg=24)

def ship(par):
    st=[(-5.6,1.15),(-5,1.45),(-3,1.55),(0,1.55),(2.6,1.5),(4.2,1.15),(5.4,.62),(6.5,.05)]
    def hull(z0,z1,k0,k1,m,sh0=0,sh1=0):
        bm=bmesh.new(); L=[]
        N=60
        for i in range(N+1):
            x=-5.6+12.1*i/N
            for a,b in zip(st,st[1:]):
                if a[0]<=x<=b[0]+1e-6: t=(x-a[0])/(b[0]-a[0]); t=t*t*(3-2*t); w=a[1]+(b[1]-a[1])*t; break
            up=max(0,(x-2)/4.5)**2
            L.append([bm.verts.new(p) for p in ((x-up*(1-k0)*3.2,-w*k0,z0+up*sh0),(x-up*(1-k1)*3.2,-w*k1,z1+up*sh1),(x-up*(1-k1)*3.2,w*k1,z1+up*sh1),(x-up*(1-k0)*3.2,w*k0,z0+up*sh0))])
        for a,b in zip(L,L[1:]):
            for j in range(4): bm.faces.new((a[j],a[(j+1)%4],b[(j+1)%4],b[j]))
        bm.faces.new(L[0]); bm.faces.new(L[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        me=bpy.data.meshes.new("h"); bm.to_mesh(me); o=bpy.data.objects.new("h",me); S.collection.objects.link(o); d=o.modifiers.new("b","BEVEL"); d.width=.05; d.segments=3; d.limit_method="ANGLE"; fin(o,m,par); o.modifiers.new("n","WEIGHTED_NORMAL"); return o
    hull(-.6,.18,.8,.9,RED()); hull(.18,1.15,.9,1,NAVY(),0,.35); hull(1.15,1.32,1.01,1.03,W(),.35,.42)
    for i in range(17): 
        for s in (-1,1): 
            o=cone(-4.8+i*.5,s*1.5,.72,.1,.1,.12,GL(),(math.pi/2,0,0),par); torus(-4.8+i*.5,s*1.55,.72,.12,.028,W(),(math.pi/2,0,0),par)
    tiers=[(-.9,8.6,2.8,1.32),(-1.05,8.1,2.66,1.92),(-1.2,7.6,2.52,2.52),(-1.4,7.0,2.38,3.12)]
    for k,(cx,l,w,z) in enumerate(tiers):
        box(cx,0,z+.27,l,w,.5,W(),.12,par); box(cx,0,z+.56,l+.22,w+.2,.09,W(),.04,par)
        n=int(l/.42)
        for i in range(n):
            x=cx-l/2+.35+i*(l-.7)/(n-1)
            for s in (-1,1):
                box(x,s*(w/2+.005),z+.29,.27,.05,.32,GL() if random.random()<.72 else BLU(),.03,par)
                if i: box(x-(l-.7)/(n-1)/2,s*(w/2+.06),z+.27,.035,.14,.46,W(),.01,par)
                box(x,s*(w/2+.12),z+.1,.34,.03,.14,mat("rail","#a9dbe8",.1,coat=.6),.01,par)
    # 앞 선교
    box(3.15,0,2.2,.9,2.5,.5,W(),.18,par); box(3.62,0,2.24,.06,2.1,.22,BLU(),.03,par); box(2.9,0,2.6,1.2,2.9,.1,W(),.05,par)
    zt=3.76; box(-1.4,0,zt+.02,6.9,2.35,.05,WOOD(),.02,par)
    box(.2,0,zt+.09,2.1,1.35,.14,W(),.06,par); box(.2,0,zt+.15,1.85,1.1,.06,mat("pool","#38cdea",.05,e=.25,coat=1),.02,par)
    ball(-.2,.2,zt+.24,.1,SKIN(),par=par,seg=20); torus(-.2,.2,zt+.2,.17,.06,RED(),par=par); ball(.6,-.2,zt+.24,.1,SKIN(),par=par,seg=20); torus(.6,-.2,zt+.2,.17,.06,YEL(),par=par)
    f=cone(-3.6,0,zt+.72,.72,.5,1.4,RED(),(0,-.12,0),par,.06); f.scale=(1.15,.72,1); f=cone(-3.66,0,zt+1.02,.62,.565,.3,YEL(),(0,-.12,0),par); f.scale=(1.17,.74,1); f=cone(-3.76,0,zt+1.44,.48,.48,.12,NAVY(),(0,-.12,0),par); f.scale=(1.15,.72,1)
    tube([(-2.3,.5,zt+1.5),(-1.5,.9,zt+1.3),(-1.15,.1,zt+1.05),(-1.8,-.6,zt+.8),(-1.3,-.9,zt+.55),(-.7,-.3,zt+.28)],.15,mat("slide","#ff7a3d",.25,coat=.6),par)
    for p in ((-2.3,.5),(-1.8,-.6),(-1.5,.9)): cone(p[0],p[1],zt+.55,.045,.045,1.2,W(),par=par)
    for i,(x,y) in enumerate(((1.6,.75),(1.6,-.75),(-.7,.95),(-2.7,-.85),(1,-.95))):
        cone(x,y,zt+.35,.02,.02,.7,W(),par=par); cone(x,y,zt+.72,.36,.02,.2,[RED(),YEL(),mat("mint","#5cc9b0",.4)][i%3],par=par); box(x+.05,y*.86,zt+.1,.42,.16,.08,W(),.03,par)
    for i in range(6):
        for s in (-1,1): o=ball(-4.2+i*1.15,s*1.62,1.55,.2,mat("boat","#ff8b2b",.35,coat=.4),(1.9,.8,.75),par,24)
    box(-1.4,1.2,zt+.27,6.9,.03,.04,W(),.01,par); box(-1.4,-1.2,zt+.27,6.9,.03,.04,W(),.01,par)
    for i in range(18):
        for s in (-1,1): box(-4.8+i*.4,s*1.2,zt+.15,.025,.025,.26,W(),0,par)
    tube([(-3.4,0,zt+1.6),(0,0,zt+1.15),(3.1,0,2.9+.4)],.012,W(),par)
    for i in range(13):
        t=i/12; x=-3.3+t*6.2; z=(1-t)**2*(zt+1.6)+2*t*(1-t)*(zt+.95)+t*t*3.3
        cone(x,0,z-.1,.1,0,.18,[RED(),YEL(),mat("mint","#5cc9b0"),W()][i%4],(math.pi,0,0),par)
    text("크루즈알리미",.2,-1.575,.76,.0001,W(),(math.pi/2,0,0),par)

def smile(h):
    # 활짝 웃는 입: 위가 평평한 반달
    bm=bmesh.new(); N=24; pts=[(-.115+.23*i/N,-.275-.012*math.sin(math.pi*i/N)) for i in range(N+1)]+[(.115*math.cos(a),-.275-.115*math.sin(a)) for a in [math.pi*i/N for i in range(1,N)]]
    f=[bm.verts.new((x,-math.sqrt(max(0,1-(x/.6)**2-(z/.57)**2))*.558-.006,z)) for x,z in pts]; bm.faces.new(f); me=bpy.data.meshes.new("m"); bm.to_mesh(me); o=bpy.data.objects.new("m",me); S.collection.objects.link(o); fin(o,mat("mouth","#a5282c",.5),h,False)
    ball(0,-.497,-.352,.045,mat("tongue","#ff8a84",.5),(1.25,.3,.6),h,24)
def unni(par):
    # 몸: 남색 승무원복, 빨간 스카프, 휴대폰
    b=cone(0,0,.62,.5,.24,1.15,NAVY(),par=par,bev=.08); torus(0,0,.1,.5,.045,YEL(),par=par)
    for z in (.45,.68,.9): ball(0,-.44+(z-.45)*.24,z,.042,YEL(),par=par,seg=20)
    torus(0,0,1.17,.23,.085,RED(),par=par); 
    for s in (-1,1): o=ball(.1*s,-.29,1.08,.12,RED(),(1.1,.45,.7),par,24); o.rotation_euler=(0,.5*s,0)
    ball(0,-.33,1.1,.055,RED(),par=par,seg=20)
    h=empty(0,0,1.78); h.parent=par; h.rotation_euler=(0,.07,0)
    ball(0,0,0,.6,SKIN(),(1,.93,.95),h,64)
    ball(0,.1,.06,.64,HAIR(),(1.03,.95,1.0),h,64)
    for x0,x1,z1 in ((.16,-.5,-.02),(.16,-.36,.13),(.16,-.18,.2),(.16,.04,.23),(.18,.28,.2),(.2,.44,.1),(.22,.54,-.04)):
        y1=-math.sqrt(max(.02,.335-x1*x1*.93-(z1*z1)*.6)); c=tube([(x0,-.3,.56),((x0+x1)/2*1.02,y1*.93-.05,.41),(x1,y1-.035,z1)],.125,HAIR(),h); sp=c.data.splines[0].bezier_points; sp[0].radius=1.1; sp[1].radius=1.0; sp[2].radius=.04
    for s in (-1,1):
        c=tube([(.52*s,-.14,.2),(.6*s,-.17,-.12),(.555*s,-.2,-.46)],.085,HAIR(),h); c.data.splines[0].bezier_points[2].radius=.04
    c=tube([(.42,.36,.1),(.86,.3,.08),(.98,.2,-.42),(.8,.1,-.86)],.2,HAIR(),h); sp=c.data.splines[0].bezier_points; sp[0].radius=.7; sp[1].radius=1.05; sp[2].radius=1.0; sp[3].radius=.15
    ball(.6,.33,.13,.13,RED(),(.7,1,1),h,24)
    for s in (-1,1):
        ball(.61*s,-.2,-.3,.035,YEL(),par=h,seg=16)
        ball(.2*s,-.515,-.1,.108,BLK(),(.82,.42,1.22),h,32); ball(.2*s-.025,-.562,-.15,.02,mat("spark2","#ffffff",.2,e=.7),par=h,seg=16); tube([(.12*s,-.552,.012),(.19*s,-.553,.038),(.27*s,-.53,.012),(.325*s,-.5,-.035)],.015,BLK(),h); tube([(.13*s,-.56,.135),(.21*s,-.548,.145),(.3*s,-.51,.1)],.012,HAIR(),h); ball(.2*s+.032,-.566,-.045,.034,mat("spark","#ffffff",.2,e=1.5),par=h,seg=16)
        ball(.36*s,-.43,-.27,.085,mat("cheek","#ff8f86",.6),(1,.3,.65),h,24)
        pass
    smile(h); ball(0,-.6,-.2,.02,SKIN(),par=h,seg=16)
    # 모자
    c=cone(-.06,.02,.72,.36,.45,.2,W(),(.1,-.14,0),h,.07); cone(-.06,0,.61,.37,.37,.1,NAVY(),(.1,-.14,0),h); o=ball(-.06,-.33,.565,.27,NAVY(),(1.1,.62,.13),h); ball(-.05,-.375,.66,.06,YEL(),par=h,seg=20)
    # 팔
    tube([(.27,0,.98),(.55,-.2,.8),(.52,-.52,.98)],.1,NAVY(),par); ball(.52,-.56,1.03,.115,SKIN(),par=par,seg=28)
    tube([(-.27,0,.98),(-.6,-.02,1.05),(-.82,-.1,1.42)],.1,NAVY(),par); ball(-.84,-.12,1.51,.12,SKIN(),par=par,seg=28)
    for a in (-.5,-.15,.2,.55): tube([(-.84,-.12,1.53),(-.84+math.sin(a)*.2,-.14,1.53+math.cos(a)*.2)],.033,SKIN(),par)
    p=empty(.5,-.68,1.22); p.parent=par; p.rotation_euler=(-.12,.12,-.1)
    box(0,0,0,.36,.05,.66,BLK(),.05,p); box(0,-.027,0,.32,.012,.6,mat("scr","#fff8ee",.3,e=.7),.03,p); box(0,-.038,.08,.2,.012,.2,mat("badge","#e0322f",.4,e=.5),.03,p); text("알",0,-.048,.08,.15,mat("tw","#ffffff",.4,e=1.2),(math.pi/2,0,0),p,.003)

def island(x,y,k,kind):
    for i in range(7): ball(x+random.uniform(-2,2)*k,y+random.uniform(-.8,.8)*k,-.2,k*random.uniform(.8,1.35),mat("isl"+str(i%2),["#7cc36a","#5fae62"][i%2],.8),(1.2,1,.9),seg=32)
    ball(x,y-.6*k,-.35,2.7*k,mat("sand","#f3d79a",.85),(1.2,.7,.2),seg=40)
    for i in range(14):
        bx=x+random.uniform(-2.3,2.3)*k; h=random.uniform(.5,1.5)*k; by=y-1.5*k+random.uniform(-.25,.25); box(bx,by,h/2+.1,.36*k,.36*k,h,mat("b"+str(i%4),["#fff3df","#ffb38a","#8fd0dc","#ffd76e"][i%4],.6),.04)
        for j in range(int(h/.28)): box(bx,by-.18*k-.01,.3+j*.27,.2*k,.02,.1,GL(),0)

S.world=bpy.data.worlds.new("w"); S.world.use_nodes=True; nt=S.world.node_tree; bg=next(n for n in nt.nodes if n.type=="BACKGROUND")
tc=nt.nodes.new("ShaderNodeTexCoord"); sp=nt.nodes.new("ShaderNodeSeparateXYZ"); rp=nt.nodes.new("ShaderNodeValToRGB"); nt.links.new(tc.outputs["Generated"],sp.inputs[0]); nt.links.new(sp.outputs["Z"],rp.inputs[0]); nt.links.new(rp.outputs[0],bg.inputs[0])
e=rp.color_ramp.elements; e[0].position=0; e[0].color=(1,.86,.74,1); e[1].position=.55; e[1].color=(.05,.33,.78,1); q=e.new(.1); q.color=(.5,.84,1,1); bg.inputs[1].default_value=.85
def sun(rot,en,col,ang): l=bpy.data.lights.new("s","SUN"); l.energy=en; l.color=col; l.angle=ang; o=bpy.data.objects.new("s",l); o.rotation_euler=rot; S.collection.objects.link(o)
sun((.85,.1,-.6),4.2,(1,.83,.62),.06)
def cam(loc,tgt,lens,fs=None,foc=None):
    c=bpy.data.cameras.new("c"); c.lens=lens; c.sensor_fit="VERTICAL"; c.sensor_height=36; o=bpy.data.objects.new("c",c); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); S.collection.objects.link(o); S.camera=o
    if fs: c.dof.use_dof=True; c.dof.aperture_fstop=fs; c.dof.focus_distance=foc
if WHICH=="1":
    sea(); r=empty(0,0,.12); ship(r); r.rotation_euler=(.02,-.035,-.62)
    for i in range(150):
        t=random.random(); s=random.choice((-1,1)); x=-5.6+11.6*t; w=1.6 if x<3 else max(.1,1.6-(x-3)*.45); a=-.62; lx,ly=x,s*(w+random.uniform(-.05,.22)); ball(lx*math.cos(a)-ly*math.sin(a),lx*math.sin(a)+ly*math.cos(a),.12+random.uniform(-.05,.1),random.uniform(.08,.24),mat("foam","#f4fdff",.8,e=.15),(1.3,1,.5),seg=14)
    island(-6.5,19,1.5,0); island(8,27,1.7,1)
    for c in ((-6,30,11,1.7),(6.5,34,14,2.2),(1,40,8.2,1.6)): cloud(*c)
    cam((7.5,-24,8.2),(.45,0,3.5),39)
else:
    sea(.1,-1.6)
    for i in range(16): box(-4+i*.55,0,-.06,.52,9,.1,WOOD(),.02)
    box(0,2.3,1.12,12,.13,.1,WOOD(),.04); box(0,2.3,.16,12,.08,.06,W(),.02)
    for i in range(41): cone(-6+i*.3,2.3,.62,.028,.028,.95,W())
    torus(1.55,2.18,.62,.36,.11,W(),(math.pi/2,0,0)); 
    for a in range(4): o=torus(1.55,2.18,.62,.36,.118,W(),(math.pi/2,0,0)); bpy.data.objects.remove(o); ball(1.55+.36*math.cos(a*math.pi/2+.78),2.17,.62+.36*math.sin(a*math.pi/2+.78),.135,RED(),(1,.95,1),seg=24)
    u=empty(-.1,-.2,0); unni(u); u.scale=(1.12,)*3; u.rotation_euler=(0,0,.12)
    island(-7,30,2.0,0); r=empty(6.2,24,-1.4); ship(r); r.scale=(.62,)*3; r.rotation_euler=(0,0,3.6)
    for c in ((-5.5,38,9,1.9),(7,42,13,2.4)): cloud(*c)
    cam((.2,-7.4,2.0),(.1,0,1.98),47,2.8,7.1)
    l=bpy.data.lights.new("k","AREA"); l.energy=170; l.size=3; l.color=(1,.9,.8); o=bpy.data.objects.new("k",l); o.location=(-2.4,-4.4,3.6); o.rotation_euler=(Vector((0,0,1.5))-o.location).to_track_quat("-Z","Y").to_euler(); S.collection.objects.link(o)
S.render.engine="CYCLES"; pr=bpy.context.preferences.addons["cycles"].preferences
for t in ("OPTIX","CUDA"):
    try: pr.compute_device_type=t; pr.get_devices(); [setattr(d,"use",True) for d in pr.devices]; S.cycles.device="GPU"; break
    except Exception as ex: print(ex)
S.cycles.samples=int(os.environ.get("SPP","96")); S.cycles.use_denoising=True; S.render.resolution_x=1080; S.render.resolution_y=1920
try: S.view_settings.view_transform="Standard"; S.view_settings.look="None"
except Exception as ex: print(ex)
S.view_settings.exposure=-.28; S.render.filepath=os.path.join(HERE,f"r{WHICH}.png"); bpy.ops.render.render(write_still=True)
