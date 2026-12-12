"""Generate the unbranded 41/120 piano accordion directly in glTF 2.0.
All construction coordinates are millimetres in the glTF basis. Convert once
when emitting positions and translations. No preexisting mesh is consumed.
"""
from pathlib import Path
from collections import defaultdict
from math import pi, sin, cos, radians
import struct, json, io
import numpy as np
from scipy.spatial.transform import Rotation
from PIL import Image
from instrument_surface import generate as generate_textures

ROOT = Path(__file__).resolve().parents[1]
LAYOUT = json.loads((ROOT / 'data/accordion_layout.json').read_text())
GLB = ROOT / 'public/assets/accordion-3d-r1/glb'
TEX = ROOT / 'asset-pack/png/textures'
MM = 0.001


def vector(a):
    return np.array(a, dtype=float)


def unit(v):
    return v / np.linalg.norm(v)


def xyz(mm):
    return (vector(mm) * MM).tolist()


def ring(w, h, r, n):
    # Counter-clockwise rounded rectangle, centered at the origin.
    return [(sx*(w/2-r)+r*cos(q*pi/2+i*pi/2/n), sy*(h/2-r)+r*sin(q*pi/2+i*pi/2/n))
            for q, (sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]) for i in range(n+1)]


class Mesh:
    def __init__(self):
        self.parts = defaultdict(lambda: [[], [], [], [], []])

    def face(self, mat, pts, normal=None, uv=None, joints=None):
        p,n,u,j,f = self.parts[mat]
        base = len(p)
        if normal is None:
            a,b,c = map(vector,pts[:3])
            normal = unit(np.cross(b-a,c-a))
        # Planar projection per face keeps the tiny repeating relief continuous on flat plates.
        a=int(np.argmin(np.abs(normal)))
        tangent=unit(np.cross(np.eye(3)[a],normal))
        other=np.cross(normal,tangent)
        tile=57.6 if mat=='Grille' else 114.
        projected=vector(pts) @ np.stack([tangent,other],axis=1)/tile
        for i,point in enumerate(pts):
            p.append(point)
            n.append(normal)
            u.append(uv[i] if uv is not None else projected[i])
            if joints is not None: j.append(joints[i])
        for i in range(2,len(pts)):
            f.extend((base,base+i-1,base+i))

    def loft(self, mat, rows, ends=True):
        count=len(rows[0])
        if ends: self.face(mat,rows[0][::-1])
        for r,s in zip(rows,rows[1:]):
            for i in range(count):
                k=(i+1)%count
                self.face(mat,[r[i],r[k],s[k],s[i]])
        if ends: self.face(mat,rows[-1])

    def box(self,mat,center,dims,r=1,bevel=0,n=1,axis=2):
        # Each bevel stays inside the nominal bounding box.
        h,k,z = np.roll(dims,2-axis)
        x,y,d = np.roll(center,2-axis)
        def pts(b,t):
            return [tuple(np.roll([x+i,y+j,d+t],axis-2)) for i,j in ring(h-2*b,k-2*b,max(.015,r-b),n)]
        sections=[(0,-z/2),(0,z/2)]
        if bevel: sections=[(bevel,-z/2),(0,-z/2+bevel),(0,z/2-bevel),(bevel,z/2)]
        self.loft(mat,[pts(*v) for v in sections])

    def disc(self,mat,x,y,profile,n=12):
        self.loft(mat,[[(x+r*cos(2*pi*i/n),y+r*sin(2*pi*i/n),z) for i in range(n)] for r,z in profile])


class Scene:
    def __init__(self, light):
        self.light=light
        self.buf=bytearray()
        self.g={'asset':{'version':'2.0','generator':'Accordion Lab procedural model'}, 'scene':0,
                'scenes':[{'nodes':[0]}], 'nodes':[], 'meshes':[], 'materials':[], 'accessors':[],
                'bufferViews':[], 'cameras':[], 'animations':[]}
        self.mat={}
        self.ids={}

    def view(self, data, target=None):
        self.buf.extend(b'\0'*(-len(self.buf)%4))
        item={'buffer':0,'byteOffset':len(self.buf),'byteLength':len(data)}
        if target: item['target']=target
        self.g['bufferViews'].append(item)
        self.buf.extend(data)
        return len(self.g['bufferViews'])-1

    def attr(self,val,width,kind=5126,target=None,bounds=False):
        a=np.asarray(val,dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[kind]).reshape((-1,width))
        assert np.isfinite(a).all()
        attr={'bufferView':self.view(a.tobytes(),target),'componentType':kind,'count':len(a),
              'type':{1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[width]}
        if bounds: attr.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        self.g['accessors'].append(attr)
        return len(self.g['accessors'])-1

    def material(self,name,color,metal=0,rough=.42):
        self.mat[name]=len(self.g['materials'])
        self.g['materials'].append({'name':name,'pbrMetallicRoughness':{
            'baseColorFactor':[*(component/255 for component in bytes.fromhex(color)),1],
            'metallicFactor':metal,'roughnessFactor':rough}})

    def surface(self,mat_name,set_name,multiplier=(1,1,1)):
        m=self.g['materials'][self.mat[mat_name]]
        pbr=m['pbrMetallicRoughness']
        pbr.update(baseColorFactor=[*multiplier,1],metallicFactor=1,roughnessFactor=1)
        def texture(suffix):
            name=set_name+'_'+suffix
            images=self.g.setdefault('images',[])
            textures=self.g.setdefault('textures',[])
            for i,im in enumerate(images):
                if im['name']==name: return {'index':i}
            filename=TEX/(name+'.png')
            if self.light:
                with Image.open(filename) as im:
                    out=io.BytesIO()
                    im.resize((1024,1024),Image.Resampling.BOX).save(out,format='PNG')
                    data=out.getvalue()
            else: data=filename.read_bytes()
            i=len(images)
            images.append({'name':name,'mimeType':'image/png','bufferView':self.view(data)})
            textures.append({'name':name,'source':i})
            return {'index':i}
        pbr.update(baseColorTexture=texture('BaseColor'),metallicRoughnessTexture=texture('ORM'))
        m.update(normalTexture=texture('Normal'),occlusionTexture=texture('ORM'))
        if set_name=='Grille': m.update(alphaMode='MASK',alphaCutoff=.5,doubleSided=True)
        if mat_name=='Body_Lacquer':
            m['extensions']={'KHR_materials_clearcoat':{'clearcoatFactor':.72,'clearcoatRoughnessFactor':.19}}
            self.g['extensionsUsed']=['KHR_materials_clearcoat']

    def mesh(self,name,m):
        out={'name':name+'Geometry','primitives':[]}
        for mat,(p,n,u,j,f) in m.parts.items():
            a={'POSITION':self.attr(vector(p)*MM,3,target=34962,bounds=True),'NORMAL':self.attr(n,3,target=34962)}
            if 'baseColorTexture' in self.g['materials'][self.mat[mat]]['pbrMetallicRoughness']:
                a['TEXCOORD_0']=self.attr(u,2,target=34962)
                tangent=np.cross(np.eye(3)[np.argmin(np.abs(n),axis=1)],n)
                tangent/=np.linalg.norm(tangent,axis=1,keepdims=True)
                a['TANGENT']=self.attr(np.c_[tangent,np.ones(len(n))],4,target=34962)
            if j:
                a['JOINTS_0']=self.attr([[i,i+1 if w else 0,0,0] for i,w in j],4,5123,34962)
                a['WEIGHTS_0']=self.attr([[1-w,w,0,0] for i,w in j],4,target=34962)
            ix=self.attr(f,1,5123 if len(p)<65536 else 5125,34963)
            out['primitives'].append({'attributes':a,'indices':ix,'material':self.mat[mat]})
        self.g['meshes'].append(out)
        return len(self.g['meshes'])-1

    def node(self,name,parent=None,pos=None,mesh=None,**attrs):
        assert name not in self.ids
        idx=len(self.g['nodes'])
        self.ids[name]=idx
        info={'name':name,**attrs}
        if pos is not None: info['translation']=xyz(pos)
        if mesh is not None: info['mesh']=self.mesh(name,mesh) if isinstance(mesh,Mesh) else mesh
        self.g['nodes'].append(info)
        if parent is not None:
            self.g['nodes'][self.ids[parent]].setdefault('children',[]).append(idx)
        return idx

    def camera(self,name,pos,target,fov,parent='Treble'):
        z=unit(vector(pos)-vector(target))
        x=unit(np.cross([0,1,0],z))
        y=np.cross(z,x)
        q=Rotation.from_matrix(np.stack([x,y,z],axis=1)).as_quat().tolist()
        c={'name':name+'Optics','type':'perspective','perspective':{'znear':.01,'zfar':8,'yfov':radians(fov)}}
        self.node(name,parent,vector(pos)-([90,0,0] if parent=='Bass' else [0,0,0]),rotation=q,
                  camera=len(self.g['cameras']),extras={'targetRest':xyz(target),'fovDeg':fov})
        self.g['cameras'].append(c)

    def save(self,path):
        self.buf.extend(b'\0'*(-len(self.buf)%4))
        self.g['buffers']=[{'byteLength':len(self.buf)}]
        data=json.dumps(self.g,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
        data+=b' '*(-len(data)%4)
        path.parent.mkdir(parents=True,exist_ok=True)
        with path.open('wb') as fp:
            fp.write(struct.pack('<4sIII4s',b'glTF',2,28+len(data)+len(self.buf),len(data),b'JSON'))
            fp.write(data)
            fp.write(struct.pack('<I4s',len(self.buf),b'BIN\0'))
            fp.write(self.buf)
        print(path.name,path.stat().st_size,'bytes,',len(self.g['nodes']),'nodes')


def bellows(s):
    b=LAYOUT['bellows']
    gap=b['closed_step_mm']
    angle=-radians(b['open_angle_per_fold_deg'])
    chain=b['joints']
    s.node(chain[0],'Accordion',[15,-243,0])
    clip={'name':b['clip'],'samplers':[],'channels':[]}
    t=s.attr([0,1],1,bounds=True)
    for vals in [[xyz([gap,0,0]),xyz([b['open_step_mm'],0,0])],
                 [[0,0,0,1],[0,0,sin(angle/2),cos(angle/2)]]]:
        clip['samplers'].append({'input':t,'output':s.attr(vals,len(vals[0])),'interpolation':'LINEAR'})
    for i,name in enumerate(chain[1:]):
        idx=s.node(name,chain[i],[gap,0,0])
        for k,path in enumerate(('translation','rotation')):
            clip['channels'].append({'sampler':k,'target':{'node':idx,'path':path}})
    s.g['animations'].append(clip)
    s.node('Bass',chain[-1],[75-17*gap,243,0])
    m=Mesh()
    for i in range(17):
        # A steel corner on each fold is part of the same skin. Midpoints
        # blend adjacent bones so opening cannot leave a gap in the cloth.
        profile=[(0,30),(.055,27),(.37,5),(.45,.45),(.5,0),(.55,.45),(.63,5),(.945,27),(1,30)]
        n=2 if s.light else 5
        for row,((f0,d0),(f1,d1)) in enumerate(zip(profile,profile[1:])):
            def level(f,d):
                return [(15+(i+f)*gap,y,z) for y,z in ring(486-2*d,194-2*d,9,n)]
            a=level(f0,d0);c=level(f1,d1)
            for k in range(len(a)):
                v=(k+1)%len(a)
                def weight(f): return (i+1,0) if f==1 else (i,f)
                corner = k%(n+1)<n
                mat='Metal_Trim' if corner and 2<=row<=5 else ('Tape' if 2<=row<=5 else 'Bellows')
                if row in (0,7): mat='Seam'
                m.face(mat,[a[k],a[v],c[v],c[k]],joints=[weight(f0)]*2+[weight(f1)]*2)
    matrices=[]
    for i in range(18):
        mat=np.eye(4)
        mat[3,:3]=xyz([-15-i*gap,243,0])
        matrices.append(mat)
    s.g['skins']=[{'name':'FoldRig','skeleton':s.ids[chain[0]],'joints':[s.ids[x] for x in chain],
                   'inverseBindMatrices':s.attr(matrices,16)}]
    s.node('BellowsSkin','Accordion',mesh=m,skin=0)


def keys_and_buttons(s):
    """The treble mesh is authored in pivot space. A key comprises a broad
    front and narrower tail, cut using actual adjacent black-key centres."""
    black_y=[k['y']*1000 for k in LAYOUT['keys'] if k['color']=='black']
    n=2 if s.light else 5
    shared={}
    for k in LAYOUT['keys']:
        m=Mesh()
        if k['color']=='white':
            local=[round(by-k['y']*1000,5) for by in black_y]
            lo=max([-9.5]+[v+6.15 for v in local if v<0])
            hi=min([9.5]+[v-6.15 for v in local if v>0])
            shape=(lo,hi)
            if shape not in shared:
                # The broad end has 1.55 mm clearance for a depressed black key.
                m.box('Key_White',(-123.25,0,.5),(43.5,19,13),1.9,.38,n)
                m.box('Key_White',(-68.25,(lo+hi)/2,.5),(66.5,hi-lo,13),.58,.12,n)
                shared[shape]=s.mesh(k['node'],m)
        else:
            shape='black'
            if shape not in shared:
                rows=[]
                for z,x0,w in [(-4,-100,11),(10,-100,11),(14.5,-98.9,10.1),(15,-98.1,9.55)]:
                    rows.append([((x0-35)/2+x,y,z) for x,y in ring(-35-x0,w,1.08,n)])
                m.loft('Key_Black',rows)
                shared[shape]=s.mesh('Sharp',m)
        s.node(k['node'],'Treble',vector(k['pivot'])*1000,shared[shape],extras=k)
    buttons={}
    sockets=Mesh()
    for b in LAYOUT['buttons']:
        key=b['mark']
        if key not in buttons:
            m=Mesh()
            p=[(3.24,-.1),(3.6,7.75),(3.54,8.44),(3.19,8.9),(2.77,9)]
            if key=='dimple_C':
                p+=[(2.26,9),(1.82,8.89),(.84,8.79)]
            elif key:
                p+=[(2.22,9),(1.9,8.8),(1.61,9),(.94,9)]
            m.disc('Button_Pearl',0,0,p,12 if s.light else 32)
            buttons[key]=s.mesh(key or 'Button',m)
        x=1000*b['x']-90
        y=1000*b['y']
        sockets.disc('Recess',x,y,[(4.24,89.95),(4.21,90.24)],12 if s.light else 20)
        s.node(b['node'],'Bass',[x,y,90],buttons[key],extras=b)
    s.node('ButtonSockets','Bass',mesh=sockets)


def ribbon(m,mat,pts,width,depth,across=(0,0,1)):
    """Continuous rectangular band swept through an ordered polyline.
    The bevelled section follows the band even when the band curves."""
    rows=[]
    pts=vector(pts)
    for i,p in enumerate(pts):
        direction=unit(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)])
        v=unit(np.cross(direction,across))
        u=np.cross(v,direction)
        rows.append([tuple(p+u*x+v*y) for x,y in ring(width,depth,min(width,depth)*.25,1)])
    m.loft(mat,rows)


def casing(s):
    n=3 if s.light else 8
    # Body is machined in two halves, with the moving left case authored
    # relative to the Bass origin. Geometry never duplicates the pivot offset.
    m=Mesh()
    m.box('Body_Lacquer',(-60,0,0),(120,486,194),14,5,n)
    s.node('TrebleCase','Treble',mesh=m)
    m=Mesh()
    m.box('Body_Lacquer',(52.5,0,-4),(105,486,186),14,5,n)
    for yy in (-219,219):
        m.box('Body_Lacquer',(58,yy,86),(74,42,22),10,3,n)
        m.box('Brass',(58,yy,96.9),(53,1,.2),.35,0,1)
        m.box('Metal_Trim',(58,yy+4,96.9),(44,1,.2),.35,0,1)
    s.node('BassCase','Bass',mesh=m)
    m=Mesh()
    m.box('Body_Lacquer',(63,0,88),(79,392,4),8,.85,n)
    for x in [31,95]:
        for y in [-185,185]: m.disc('Metal_Trim',x,y,[(1.5,90),(1.32,90.45)],12)
    s.node('ButtonBoard','Bass',mesh=m)
    m=Mesh()
    m.box('Body_Lacquer',(-171,0,14),(116,486,69),7,2,n)
    m.box('Recess',(-172,0,46.7),(116,480,8),4,1,n)
    m.box('Metal_Trim',(-228,0,24),(2,463,1.5),.4,0,2)
    for yy in (-241,241):
        m.box('Body_Lacquer',(-171,yy,44),(114,4,44),1.68,.8,n)
    s.node('KeyBed','Treble',mesh=m)
    # A raised frame and thin inset band terminate the pleats at both ends.
    for parent,side,x in [('Treble','Treble',7.5),('Bass','Bass',-7.5)]:
        m=Mesh()
        m.box('Body_Lacquer',(x,0,0),(15,486,194),12,2,n,axis=0)
        for dx,material,w in [(-4,'Metal_Trim',1.4),(0,'Brass',.7),(4,'Metal_Trim',1.4)]:
            m.box(material,(x+dx,0,0),(w,486.06,194.06),12,.14,n,axis=0)
        s.node(side+'Frame',parent,mesh=m)
    # Backplates, ports and inset feet.
    for parent,mid in [('Treble',-60),('Bass',52)]:
        m=Mesh()
        m.box('Tape',(mid,0,-97),(84,436,1.1),9,.31,n)
        for xx in (-33,33):
            for yy in (-209,209):
                m.disc('Metal_Trim',mid+xx,yy,[(2.2,-98.2),(2.5,-97)],12)
        for xx in range(-30,31,6):
            for yy in (-105,105):
                m.box('Recess',(mid+xx,yy,-97.55),(3.4,148,.35),1.58,.08,1)
        s.node(parent+'Back','Treble' if parent=='Treble' else 'Bass',mesh=m)
    m=Mesh()
    for y in (-194,194):
        for z in (-66,61):
            m.box('Tape',(104,y,z),(2.09,32,26),8,.93,n,0)
    for j in range(-12,13):
        m.box('Recess',(104.98,j*11,5),(0.12,5.4,90),2.45,0,2,0)
    s.node('BassEnd','Bass',mesh=m)


def grille(s):
    n=3 if s.light else 6
    m=Mesh()
    m.box('Recess',(-47,0,96),(75,421,3),17,.8,n)
    # The perforated metal plate sits 1.2 mm above the inset black fabric.
    m.box('Grille',(-47,0,98.2),(70,411,1),14,.25,n)
    for x in [-82,-12]:
        m.box('Metal_Trim',(x,0,99.1),(2.1,384,3.8),.98,.4,2)
    for x in [-87,-7]:
        m.box('Brass',(x,0,97.1),(1.0,417,1.2),.41,.26,1)
    # Paired, swept chevrons and a fluted central spine. A heavier variant
    # adds secondary ribs and stitch-like studs backed by the perforated plate.
    for i in range(-8,9):
        cy=22*i
        for side in [-1,1]:
            points=[(-47+side*d,cy+delta,100.6+1.65*sin(pi*d/35))
                    for d,delta in [(2,-5),(11,-4),(22,2),(29,4),(35,4)]]
            ribbon(m,'Metal_Trim',points,2.2,3.1)
            if not s.light:
                ribbon(m,'Body_Lacquer',[(x,y-3.3,z-.8) for x,y,z in points],1.15,1.15)
                m.disc('Brass',-47+side*31,cy-4,[(.9,98.8),(.84,99.4)],8)
    m.box('Body_Lacquer',(-47,0,100.6),(7,398,5),3,1,n)
    for x in [-49,-45]: m.box('Metal_Trim',(x,0,103.1),(.86,392,.8),.41,.17,1)
    for y in [-212,212]:
        m.box('Metal_Trim',(-47,y,97.9),(57,2.5,2.7),1,.5,2)
        m.box('Brass',(-47,y*1.025,97.8),(37,1,2),.37,.24,1)
        for x in [-80,-14]:m.disc('Metal_Trim',x,y,[(1.55,97),(1.44,98)],12)
    s.node('Grille','Treble',mesh=m)


def switches(s):
    for side,parent,total,x,spacing,z in [('T','Treble',7,-102,39,97),('B','Bass',3,11,47,89)]:
        m=Mesh()
        m.box('Recess',(x,0,z),(25,(total+1)*spacing,1.8),8,.6,2)
        s.node(parent+'RegisterBank',parent,mesh=m)
        for i in range(total):
            m=Mesh()
            m.box('Body_Lacquer',(0,0,3),(22,spacing-1,6),4,1,2)
            m.box('Vellum',(0,0,6),(18,spacing-4,6),3.4,1,2)
            m.disc('Body_Lacquer',0,0,[(6,9),(5.8,9.12)],16)
            m.disc('Vellum',0,0,[(5.1,9.12),(5.04,9.2)],16)
            for h in [-1.7,1.7]:
                m.box('Body_Lacquer',(0,h,9.22),(9.65,.45,.06),.19,0,1)
            for k in range(3):
                if (i+1) & (1<<k): m.disc('Body_Lacquer',0,3*(k-1),[(.81,9.27),(.8,9.35)],8)
            s.node('Reg_'+side+str(i+1),parent,[x,(i-(total-1)/2)*spacing,z],m,
                   extras={'travel':.003,'press_dir':[0,0,-1],'purpose':'visual'})
    m=Mesh()
    m.box('Button_Pearl',(0,0,3),(8,21,6),3,.7,2)
    for y in [-6,-3,0,3,6]:m.box('Grille',(0,y,5.98),(5,.85,.32),.35,0,1)
    s.node('AirButton','Bass',[27,62,90],m,extras={'travel':.004,'press_dir':[0,0,-1]})


def straps(s):
    m=Mesh()
    for sign in [-1,1]:
        points=[(-57+sign*(23+44*cos(a)),219*sin(a),-88-75*cos(a)) for a in np.linspace(-pi/2,pi/2,24)]
        ribbon(m,'Leather',points,34,5,(1,0,0))
        for edge in [-1,1]:
            ribbon(m,'Tape',[(x+edge*13,y,z-1.6) for x,y,z in points],1.3,3,(1,0,0))
        for idx in (1,-2):
            x,y,z=points[idx]
            m.box('Metal_Trim',(x,y,z-5),(38,9,7),3,1,3)
    s.node('ShoulderStraps','Treble',mesh=m)
    m=Mesh()
    for sign in [-1,1]:
        # The bellows straps are folded back onto the fixed case during play.
        ribbon(m,'Leather',[(-112,sign*241,-34),(-76,sign*246,-34),
                            (-23,sign*246,-34),(7,sign*241,-34)],23,5)
        m.box('Brass',(-83,sign*248,-34),(11,4,18),3,.58,2,1)
    s.node('BellowsStraps','Treble',mesh=m)
    m=Mesh()
    ribbon(m,'Leather',[(97,219,3),(119,213,3),(135,161,3),(143,0,3),
                        (135,-161,3),(119,-213,3),(97,-219,3)],50,7)
    for x,y in [(111,216),(111,-216)]:
        m.box('Metal_Trim',(x,y,3),(17,10,51),4,1,2)
    m.disc('Tape',97,221,[ (14,15),(14,22)],24)
    m.disc('Metal_Trim',97,221,[(10,22),(9,23)],20)
    s.node('BassStrap','Bass',mesh=m)


def build(light):
    s=Scene(light)
    s.material('Body_Lacquer','030508',.12,.22)
    s.material('Key_White','fff5dc',0,.28)
    s.material('Key_Black','050609',0,.30)
    s.material('Button_Pearl','fffaea',.05,.23)
    s.material('Bellows','780408',0,.74)
    s.material('Metal_Trim','aeac9f',.8,.25)
    s.material('Leather','050609',0,.67)
    s.material('Grille','8c807f',.85,.37)
    s.material('Tape','050607',.05,.5)
    s.material('Seam','150104',.04,.7)
    s.material('Brass','ae7e43',.77,.29)
    s.material('Recess','010102',0,.73)
    s.material('Vellum','f0dbae',.05,.24)
    for material,atlas in [('Key_White','Keys'),('Button_Pearl','Keys'),('Body_Lacquer','Body'),
                            ('Leather','Straps'),('Bellows','Bellows'),('Grille','Grille')]:
        s.surface(material,atlas)
    s.node('Accordion',extras={'units':'m','layoutVersion':'1.1','variant':'light' if light else 'standard'})
    s.node('Treble','Accordion')
    bellows(s)
    keys_and_buttons(s)
    casing(s)
    grille(s)
    switches(s)
    straps(s)
    s.camera('Cam_Audience',[-20,0,1450],[-20,0,0],30)
    s.camera('Cam_Player',[0,720,265],[0,0,50],45)
    s.camera('Cam_Keyboard',[-550,100,500],[-170,100,70],30)
    s.camera('Cam_BassBoard',[156,0,600],[156,0,90],41,'Bass')
    s.camera('Cam_Bellows',[50,950,350],[50,0,0],35)
    s.save(GLB/('accordion_light.glb' if light else 'accordion.glb'))


if __name__=='__main__':
    generate_textures()
    for light in (True,False): build(light)
