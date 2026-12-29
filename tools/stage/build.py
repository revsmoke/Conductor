"""Build custom modular meshes for the conductor's view.
blender -b -t 3 --factory-startup -P tools/stage/build.py
"""
from pathlib import Path
from math import pi, cos, sin, radians
import bpy
from mathutils import Vector, Matrix

out = Path(__file__).resolve().parents[2] / "public/stage"
out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# Coordinates in the script follow the web stage (+Y up, +Z faces conductor).
V = Vector
U = V((0, 1, 0))
X = V((1, 0, 0))
Z = V((0, 0, 1))
verts, faces, inks, modes = [], [], [], []

# Each component has an independent skin, material response and motion weight.
COAT = (0x262739, 0)
LAPEL = (0x3b3b48, 0)
BLACK = (0x141422, 0)
CHAR = (0x100f17, 0)
METAL = (0x464351, 1)
WHITE = (0xe1dcd0, 0)
PAGE = (0xe9c797, 2)
SKIN = (0xf0b694, 3)
CHEEK = (0xb25041, 3)
HAIR = (0x382032, 4)
GOLD = (0xd9893a, 1)
SILVER = (0xc4b8ac, 1)
BRASS = (0xf3b259, 1)
DARK = (0x692d1e, 1)
WOOD = (0xbb4920, 1)
ROSE = (0x552635, 0)
LIGHT = (0xffcf78, 2)

def add(points, polys, ink, weight=0):
    i = len(verts)
    verts.extend((p[0], -p[2], p[1]) for p in points)
    for poly in polys:
        faces.append(tuple(i+j for j in poly))
        inks.append(ink[0])
    modes.extend((ink[1], w) for w in (weight if isinstance(weight, list) else [weight]*len(points)))

def bake(name):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    color = me.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    uv = me.uv_layers.new(name="SurfaceMotion")
    for p, ink in zip(me.polygons, inks):
        rgb = tuple(((ink >> i) & 255)/255 for i in (16,8,0)) + (1.,)
        for k in p.loop_indices:
            color.data[k].color_srgb = rgb
            surf, motion = modes[me.loops[k].vertex_index]
            uv.data[k].uv = (surf, 1.-motion)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for items in (verts, faces, inks, modes):
        items.clear()

def tube(a, b, r, ink, end=None, n=8, weight=0):
    a, b = V(a), V(b)
    d = (b-a).normalized()
    u = d.cross(X if abs(d.x)<.8 else Z).normalized()
    v = d.cross(u)
    R = r if end is None else end
    pts = [center + radius * (u*cos(2*pi*i/n)+v*sin(2*pi*i/n)) for center, radius in ((a, r), (b, R)) for i in range(n)]
    quads = [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    quads.extend([tuple(reversed(range(n))),tuple(range(n,2*n))])
    if isinstance(weight, tuple):
        weight = [weight[0]]*n + [weight[1]]*n
    add(pts, quads, ink, weight)

def chain(points, radius, ink, n=6, weight=0):
    for a,b in zip(points, points[1:]):
        tube(a,b,radius,ink,n=n,weight=weight)

def prism(center, dims, ink, angles=(0,0,0), weight=0):
    rot = Matrix.Rotation(angles[1],3,'Y') @ Matrix.Rotation(angles[0],3,'X') @ Matrix.Rotation(angles[2],3,'Z')
    pts = [V(center)+rot @ V((dims[0]*x/2,dims[1]*y/2,dims[2]*z/2)) for x in (-1,1) for y in (-1,1) for z in (-1,1)]
    add(pts, [(0,1,3,2),(4,6,7,5),(2,3,7,6),(0,4,5,1),(1,5,7,3),(0,2,6,4)],ink,weight)

def shape(center, dims, rings, ink, n=10, weight=0):
    pts = [V(center)+V((dims[0]*rx*cos(2*pi*i/n),dims[1]*h,dims[2]*rz*sin(2*pi*i/n))) for h,rx,rz in rings for i in range(n)]
    quads = [(k*n+i, (k+1)*n+i, (k+1)*n+(i+1)%n, k*n+(i+1)%n) for i in range(n) for k in range(len(rings)-1)]
    quads.extend([tuple(range(n)),tuple(reversed(range(len(pts)-n,len(pts))))])
    add(pts,quads,ink,weight)

def oval(center, dims, ink, n=8, cuts=4, weight=0):
    rings = [(sin(a), cos(a), cos(a)) for a in [2.65*(i/cuts-.5) for i in range(cuts+1)]]
    shape(center, dims, rings, ink, n, weight)

# Wardrobe and individual silhouettes.
for skirt in (False, True):
    for s in (-1,1):
        tube((.115*s,.49,0),(.16*s,.51,.425),.116,BLACK,.087)
        tube((.16*s,.53,.42),(.16*s,.07,.46),.09,BLACK,.057)
        oval((.16*s,.061,.531),(.086,.071,.156),CHAR,n=7,cuts=3)
    if skirt:
        shape((0,.06,.42),(.265,.55,.195),[(0,1.15,1.12),(.87,.99,.98),(1,.7,.74)],BLACK)
    # Body with tailored shoulders
    shape((0,.485,0),(.24,.68,.16),[(0,.90,1),(.41,.73,.83),(.84,1,1),(.92,.92,.94),(1,.41,.65)],COAT,n=12)
    tube((0,1.103,0),(0,1.249,0),.076,SKIN)
    add([(-.109,1.143,.092),(.109,1.143,.092),(0,.853,.185)],[(0,2,1)],SKIN if skirt else WHITE)
    for s in (-1,1):
        add([(.1*s,1.145,.106),(.194*s,1.088,.118),(.09*s,1.055,.153),(.148*s,1.03,.143),(0,.816,.169)],[(0,1,2),(0,2,4),(2,3,4)],LAPEL)
        if not skirt:
            tube((0,1.104,.126),(.073*s,1.10,.131),.015,CHAR,.034,5)
        else:
            chain([(.085*s,1.14,.13),(.066*s,1.035,.15),(0,.988,.155)],.007,GOLD)
    bake("Gown" if skirt else "Suit")

for style in range(4):
    # Short waves, high knot, long bob, close crop
    shape((0,1.327,.017),(.147,.186,.161),[(-.96,.54,.62),(-.48,.91,.95),(.22,1,1),(.8,.83,.85),(1,.36,.42)],SKIN,n=12)
    for s in (-1,1):
        oval((.139*s,1.322,.023),(.029,.044,.032),SKIN,n=6,cuts=3)
        # Inlaid eyes
        oval((.056*s,1.327,.169),(.0125,.016,.008),CHAR,n=5,cuts=2)
        tube((.036*s,1.352,.175),(.078*s,1.36,.149),.007,HAIR,n=5)
        if style in (1,2): tube((.149*s,1.297,.038),(.149*s,1.257,.038),.009,BRASS,.015,6)
    tube((0,1.333,.171),(0,1.293,.196),.009,SKIN,.018,6)
    tube((-.026,1.249,.166),(.026,1.249,.166),.005,CHEEK,n=5)
    shape((0,1.361,.0),(.16,.198,.182),[(.02,.99,.96),(.38,1,1),(.8,.80,.74),(1,.36,.42)],HAIR,n=11)
    oval((0,1.354,-.091),(.157,.16,.12),HAIR)
    if style==0:
        oval((-.052,1.443,.101),(.125,.089,.096),HAIR)
        oval((.077,1.438,.112),(.08,.071,.066),HAIR)
    if style==1:
        oval((0,1.485,-.137),(.11,.127,.126),HAIR,n=9)
        tube((-.044,1.515,-.062),(.137,1.651,-.083),.009,BRASS,n=6)
    if style==2:
        oval((0,1.314,-.105),(.187,.23,.134),HAIR)
        for s in (-1,1):
            oval((.137*s,1.277,.075),(.058,.15,.064),HAIR)
    bake("Head"+str(style))

# Chair, lamp and open part. The shallow angle leaves the pages visible.
for s in (-1,1):
    for z in (-.18,.184):
        tube((s*.235,0,z*1.2),(s*.20,.46,z),.019,METAL,n=6)
    tube((.206*s,.46,-.19),(.206*s,.92,-.26),.015,METAL,n=6)
prism((0,.429,0),(.5,.09,.43),ROSE)
prism((0,.811,-.259),(.494,.224,.065),ROSE,(-.157,0,0))
bake("Seat")

for i in range(3):
    a=i*pi*2/3
    tube((.178*cos(a),.011,.178*sin(a)),(0,.125,0),.013,METAL,n=5)
tube((0,.1,0),(0,.88,0),.015,METAL)
prism((0,.873,.0),(.561,.02,.354),BLACK,(-.166,0,0))
for s in (-1,1):
    prism((.129*s,.902,.0),(.251,.011,.319),PAGE,(-.166,0,.024*s))
    for i in (-.1,-.042,.016,.074):
        prism((.13*s,.914+i*.167,i*.986),(.19,.004,.011),(0x885544,0),(-.166,0,.025*s))
tube((.26,.90,.143),(.26,1.002,.143),.009,METAL)
tube((.27,.99,.144),(.008,.99,.144),.016,BRASS)
tube((.25,.986,.16),(.012,.986,.16),.011,LIGHT)
bake("Stand")

def arm(s, elbow, hand, motion=0):
    shoulder = (.185*s,1.054,.0)
    tube(shoulder,elbow,.083,COAT,.062,8,(0,.53*motion))
    oval(shoulder,(.084,.082,.082),COAT,7,3)
    a, b = V(elbow),V(hand)
    oval(elbow,(.063,.064,.062),COAT,6,2,.53*motion)
    tube(elbow,a.lerp(b,.86),.062,COAT,.049,8,(.53*motion,.94*motion))
    tube(a.lerp(b,.80),a.lerp(b,.935),.043,WHITE,n=7,weight=(.91*motion,.986*motion))
    oval(hand,(.049,.057,.055),SKIN,n=8,cuts=3,weight=motion)

# Carved shoulders, waist, edge binding, bridge, fingerboard, scroll and strings
# are built on the local instrument frame, from tail to pegbox.
def fiddle(a, b, normal, width, depth):
    a,b = V(a),V(b)
    d=b-a
    side = d.cross(V(normal)).normalized()
    front=side.cross(d).normalized()
    def p(t,x,y):
        return a+d*t+side*width*x+front*depth*y
    outline=[(0,0),(.016,.535),(.063,.89),(.15,1),(.221,.93),(.267,.71),(.277,.79),(.293,.57),(.367,.52),(.412,.677),(.414,.54),(.49,.782),(.548,.74),(.602,.50),(.625,0)]
    rim = outline + [(t,-x) for t,x in reversed(outline[1:-1])]
    length = len(rim)
    pts = [p(t,x*r,y) for y,r in ((-.84,1),(.73,1),(.87,1.04),(.95,.95)) for t,x in rim]
    for j in range(3):
        add(pts[j*length:(j+2)*length],[(i,(i+1)%length,length+(i+1)%length,length+i) for i in range(length)], [DARK,WOOD,GOLD][j])
    for j in (0,3):
        add(pts[j*length:(j+1)*length]+[p(.32,0,(-1 if not j else 1)*1.42)], [(i,(i+1)%length,length) for i in range(length)],WOOD if j else DARK)
    tube(p(.59,0,.0),p(.968,0,.90),width*.18,DARK,width*.113)
    tube(p(.383,0,1.44),p(.965,0,1.17),width*.16,BLACK,width*.098)
    tube(p(.006,0,1),p(.166,0,1.54),width*.06,BLACK,width*.18)
    tube(p(.30,-.235,1.46),p(.30,.235,1.46),width*.054,PAGE,n=6)
    for s in (-1,1):
        chain([p(.221,.48*s,1.178),p(.256,.385*s,1.211),p(.349,.322*s,1.30),p(.368,.21*s,1.34)],width*.021,CHAR,n=4)
        chain([p(.13,s*.091,1.67),p(.30,s*.1,1.72),p(.946,s*.046,1.41)],width*.011,SILVER,n=4)
        for t in (.9,.95):
            tube(p(t,0,.88),p(t,s*.30,.88),width*.024,BLACK,width*.056,5)
    oval(p(.994,0,.86),(width*.154,)*3,WOOD,7,3)

def bow(a,b,motion):
    a,b=V(a),V(b)
    d=b-a
    tube(a,b,.008,DARK,n=6,weight=motion)
    off = U*.018 if motion==1 else Z*.02
    tube(a-off,b-off,.0057,WHITE,n=5,weight=motion)
    tube(a,a+d*.108,.014,CHAR,n=6,weight=motion)
    for p in (a,b):
        tube(p,p-off,.008,BRASS,n=5,weight=motion)

fiddle((.058,1.155,.101),(.623,1.059,.50),U,.122,.036)
arm(1,(.372,.805,.226),(.525,1.077,.414))
arm(-1,(-.363,.971,.325),(-.138,1.125,.575),1)
bow((-.208,1.100,.646),(.618,1.36,-.143),1)
bake("Violin")

fiddle((0,.156,.716),(.245,1.526,.207),Z,.239,.086)
tube((-.016,.012,.772),(0,.16,.716),.012,SILVER,n=6)
arm(1,(.401,.919,.176),(.208,1.253,.354))
arm(-1,(-.346,.709,.404),(-.298,.661,.765),-1)
bow((-.376,.67,.798),(.568,.566,.635),-1)
bake("Cello")

def bell(a, b, r, d, ink):
    axis=V(d).normalized()
    a,b=V(a),V(b)
    tube(a,b,.027,ink,r*.4,10)
    tube(b,b+axis*.085,r*.4,ink,r,14)
    tube(b+axis*.085,b+axis*.099,r,BRASS,r,14)
    tube(b+axis*.099,b+axis*.102,r*.91,DARK,r*.91,14)
    tube(b+axis*.102,b+axis*.104,r*.56,CHAR,r*.56,14)

# Coiled brass tubing and valve slides
tube((0,1.254,.15),(0,1.254,.624),.018,GOLD)
for i in range(3):
    z=.42+i*.049
    tube((0,1.143,z),(0,1.314,z),.019,BRASS)
    tube((0,1.314,z),(0,1.333,z),.011,SILVER,.021)
chain([(0,1.254,.62),(.01,1.23,.666),(.02,1.15,.669),(.03,1.115,.62),(.07,1.115,.362),(.07,1.16,.30),(.07,1.226,.304)],.022,GOLD)
bell((.07,1.226,.299),(.07,1.225,.681),.119,Z,GOLD)
arm(-1,(-.277,.927,.26),(-.038,1.307,.47))
arm(1,(.315,.911,.133),(.07,1.149,.422))
bake("Trumpet")

for r in (.143,.176,.202):
    pts = [(.20+r*cos(i*pi/10),.885+r*sin(i*pi/10),.346) for i in range(21)]
    chain(pts,.016,BRASS)
chain([(.005,1.248,.175),(.01,1.22,.338),(.09,1.074,.346)],.021,GOLD)
for x in (.115,.171,.227):
    tube((x,1.085,.352),(x,.811,.356),.021,BRASS)
bell((.375,.831,.342),(.45,1.183,.451),.19,(.22,1,.32),GOLD)
arm(-1,(-.288,.86,.192),(.09,1.061,.383))
arm(1,(.417,.788,.189),(.355,.922,.352))
bake("Horn")

tube((0,1.26,.173),(0,.716,.647),.023,CHAR,.034)
bell((0,.80,.568),(0,.725,.636),.069,(0,-1,1),BLACK)
for i in range(8):
    a=V((0,1.26,.173)).lerp(V((0,.716,.647)),i/10+.125)
    tube(a,a+V((0,-.011,.01)),.032,SILVER,n=7)
arm(1,(.25,.83,.225),(.007,1.108,.325))
arm(-1,(-.213,.718,.266),(-.031,.882,.502))
bake("Oboe")

tube((.09,1.254,.206),(-.735,1.178,.296),.019,SILVER)
for i in range(12):
    a=V((.09,1.254,.206)).lerp(V((-.735,1.178,.296)),.034+.077*i)
    tube(a,a+U*.039,.008,SILVER,.016,n=6)
arm(1,(.18,.885,.247),(-.119,1.243,.269))
arm(-1,(-.535,.882,.214),(-.482,1.22,.278))
bake("Flute")

for s in (-1,1):
    x=.442*s
    a=V((x,.472,.663))
    shape(a,(.417,.535,.417),[(0,.126,.126),(.19,.56,.56),(.52,.918,.918),(1,1,1)],WOOD,n=16)
    tube(a+U*.53,a+U*.563,.432,METAL,n=18)
    tube(a+U*.56,a+U*.574,.394,WHITE,n=18)
    for i in range(6):
        p=V((cos(i*pi/3),0,sin(i*pi/3)))
        tube(a+U*.20+p*.337,a+U*.56+p*.422,.017,BRASS,n=6)
        if i%2:
            tube(a-U*.467+p*.397,a+U*.35+p*.363,.026,METAL)
    h=V((.26*s,1.105,.44))
    arm(s,(.317*s,.838,.209),h,s)
    t=V((x,1.298,.726))
    tube(h,t,.012,GOLD,weight=s)
    oval(t,(.041,)*3,WHITE,n=7,cuts=3,weight=s)
bake("Timpani")

bpy.ops.export_scene.gltf(filepath=str(out / "ensemble.glb"),export_format='GLB',
    export_vertex_color='ACTIVE',export_normals=True,export_animations=False,
    export_active_vertex_color_when_no_material=True, export_cameras=False, export_lights=False)
