# 여러 장 뽑기: blender -b -P studio3d/render.py -- <장면 이름> <프레임 목록: 0-24,30>   환경: SPP, PCT(해상도 %), OUT, SEED
import sys,os,time
HERE=os.path.dirname(os.path.abspath(__file__)); A=sys.argv[sys.argv.index("--")+1:]; EPI=os.environ.get("EPI","ep01"); T0=time.time()
exec(compile(open(os.path.join(HERE,"rig.py"),encoding="utf-8").read(),"rig.py","exec"))
cam((0,-10,2),(0,0,2),47); S.camera.data.sensor_width=20.25
exec(compile(open(os.path.join(HERE,EPI,"scenes.py"),encoding="utf-8").read(),"scenes.py","exec"))
name,fr=A[0],[]
for p in A[1].split(","): a,_,b=p.partition("-"); fr+=range(int(a),int(b or a)+1)
S.render.engine="CYCLES"; S.cycles.device="CPU"; S.cycles.samples=int(os.environ.get("SPP","24")); S.cycles.use_denoising=True; S.cycles.seed=0
S.render.use_persistent_data=True; S.render.resolution_x=1080; S.render.resolution_y=1920; S.render.resolution_percentage=int(os.environ.get("PCT","100"))
S.cycles.max_bounces=6; S.cycles.diffuse_bounces=3; S.cycles.glossy_bounces=3; S.cycles.transmission_bounces=2
S.view_settings.view_transform="Standard"; S.view_settings.look="None"; S.view_settings.exposure=-.28
im=S.render.image_settings; im.file_format="JPEG"; im.quality=96
out=os.environ.get("OUT","/tmp/fr"); os.makedirs(out,exist_ok=True)
TH=name=="thumb"; CV=name=="cover"; name="l1" if TH or CV else name
if CV: S.camera.data.shift_y=-.025
if TH: S.render.resolution_x=1280; S.render.resolution_y=720; S.camera.data.shift_x=-.405; S.camera.data.shift_y=-.09
sh=dict(SHOTS)[name]; st=LN[name]["s"]; D=LN[name]["e"]-st; up=sh(st,D); print("장면 만들기 %.1f초"%(time.time()-T0),flush=True)
for n in fr:
    t=time.time(); up(n/FPS-st)
    if os.environ.get("PROBE"):
        dg=bpy.context.evaluated_depsgraph_get(); C=S.camera; x,y=(float(v) for v in os.environ["PROBE"].split(",")); h=18/C.data.lens; d=C.matrix_world.to_quaternion()@Vector(((2*x-1)*h*9/16,(1-2*y)*h,-1)); q=S.ray_cast(dg,C.matrix_world.translation,d); o=q[4]; print("장 맞은 것",o and (o.name,[m.name for m in o.data.materials],tuple(o.matrix_world.translation),o.parent and o.parent.name),flush=True)
    if TH: S.camera.data.lens*=1.32
    S.render.filepath=os.path.join(out,("thumb%05d.jpg" if TH else "cover%05d.jpg" if CV else "f%05d.jpg")%n); bpy.ops.render.render(write_still=True); print("장 %d %.1f초"%(n,time.time()-t),flush=True)
