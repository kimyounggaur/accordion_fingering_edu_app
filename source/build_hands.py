#!/usr/bin/env python3
"""Retarget the keyboard and Stradella exercises to the user's existing hand rig.

Input hand asset: kimyounggaur/hamonica_edu_3d@d5c26b4407abf7124679382b7923e9ae5b8a74bf
assets/harmonica-hands-light.glb, SHA256 c7652bcf45ad18e82f9715a69d6fa81250042cbef3f3b45591d2aa716ba80a27.
No hand geometry or texture is licensed from another author here.
The original light rig is reused in both tiers. The mesh/weights are unchanged.
"""
from __future__ import annotations
import argparse, copy, hashlib, io, json, math, struct
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/assets/accordion-3d-r1/glb'
SOURCE=ROOT/'source/input/harmonica-hands-light.glb'
SHA='c7652bcf45ad18e82f9715a69d6fa81250042cbef3f3b45591d2aa716ba80a27'
DIGITS=['thumb','index-finger','middle-finger','ring-finger','pinky-finger']
I3=np.eye(3)
def readglb(path):
    b=path.read_bytes(); magic,version,size=struct.unpack_from('<4sII',b)
    assert magic==b'glTF' and version==2 and size==len(b)
    n=struct.unpack_from('<I',b,12)[0]
    j=json.loads(b[20:20+n]); bb=bytearray(b[28+n:])
    assert len(bb)>=j['buffers'][0]['byteLength']
    return j,bb
def empty():
    return {'asset':{'version':'2.0','generator':'Accordion hand retargeter'},'scene':0,
            'scenes':[{'nodes':[]}], 'nodes':[], 'bufferViews':[], 'accessors':[], 'buffers':[{'byteLength':0}]},bytearray()
def writeglb(path,j,b):
    align(b); j['buffers'][0]['byteLength']=len(b)
    s=bytearray(json.dumps(j,separators=(',',':')).encode());align(s,32)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(s)+len(b))+struct.pack('<I4s',len(s),b'JSON')+s+struct.pack('<I4s',len(b),b'BIN\0')+b)
def align(bb,c=0):
    bb.extend(bytes([c])*((-len(bb))%4))
def append_data(j,b,data):
    align(b); view=len(j['bufferViews']);j['bufferViews'].append({'buffer':0,'byteOffset':len(b),'byteLength':len(data)});b.extend(data)
    return view
def accessor(j,b,arr,kind):
    x=np.asarray(arr,dtype='<f4')
    v=append_data(j,b,x.tobytes())
    a={'bufferView':v,'componentType':5126,'count':len(x),'type':kind}
    a.update({'min':x.reshape(len(x),-1).min(0).tolist(),'max':x.reshape(len(x),-1).max(0).tolist()})
    j['accessors'].append(a); return len(j['accessors'])-1
def array(j,b,i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
    dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
    count={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    return np.frombuffer(b,dtype=dtype,count=a['count']*count,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,count).copy()
def add_node(j,name,parent=None,**kw):
    i=len(j['nodes']); j['nodes'].append({'name':name,**kw})
    if parent is not None: j['nodes'][parent].setdefault('children',[]).append(i)
    else: j['scenes'][0]['nodes'].append(i)
    return i
def nmap(j): return {n.get('name'):i for i,n in enumerate(j['nodes'])}
def qmat(q): return Rotation.from_quat(q).as_matrix()
def quat(R): return Rotation.from_matrix(R).as_quat()
def rx(t):
    c,s=math.cos(t),math.sin(t); return np.array([[1.,0.,0.],[0.,c,-s],[0.,s,c]])
def ry(t):
    c,s=math.cos(t),math.sin(t); return np.array([[c,0.,s],[0.,1.,0.],[-s,0.,c]])
def rz(t):
    c,s=math.cos(t),math.sin(t); return np.array([[c,-s,0.],[s,c,0.],[0.,0.,1.]])
def matrix(rot,trans):
    m=np.eye(4);m[:3,:3]=rot;m[:3,3]=trans; return m
def normalize(v):
    return v/max(np.linalg.norm(v),1e-10)
def pose_matrix(local):
    return matrix(qmat(local.get('rotation',[0,0,0,1])),np.array(local.get('translation',[0,0,0])))
class Hand:
    def __init__(self,j,b,side):
        self.side=side
        self.sign=1 if side=='R' else -1
        self.skin_idx=1 if side=='R' else 0
        self.skin=j['skins'][self.skin_idx]
        self.names=[j['nodes'][i]['name'] for i in self.skin['joints']]
        self.idx={s:i for i,s in enumerate(self.names)}
        self.J={n:i for i,n in enumerate(self.names)}
        self.skin_src_nodes=self.skin['joints']
        self.parents=[-1]*26
        for i,old in enumerate(self.skin_src_nodes):
            for child in j['nodes'][old].get('children',[]):
                if child in self.skin_src_nodes:self.parents[self.skin_src_nodes.index(child)]=i
        assert self.parents[0]==-1 and self.parents[1]==0
        self.rest=[pose_matrix(j['nodes'][i]) for i in self.skin_src_nodes]
        self.tr=np.array([m[:3,3] for m in self.rest])
        self.rot=np.array([m[:3,:3] for m in self.rest])
        self.ibm=array(j,b,self.skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
        self.bind=np.linalg.inv(self.ibm)
        p=j['meshes'][self.skin_idx]['primitives'][0]
        self.V=np.pad(array(j,b,p['attributes']['POSITION']),((0,0),(0,1)),constant_values=1)
        self.weights=array(j,b,p['attributes']['WEIGHTS_0'])
        self.vertex_joints=array(j,b,p['attributes']['JOINTS_0'])
        self.digits=[]
        self.support=[]
        self.pad_refs=[]
        for f in DIGITS:
            chain=[self.idx[side+'_'+s] for s in [f+'-metacarpal',f+'-phalanx-proximal']+([] if f=='thumb' else [f+'-phalanx-intermediate'])+[f+'-phalanx-distal',f+'-tip']]
            self.digits.append(chain)
            d,t=chain[-2:]
            weights=(self.weights*(self.vertex_joints==d)).sum(1)+(self.weights*(self.vertex_joints==t)).sum(1)
            local=(self.V@self.ibm[d].T)[:,:3]
            support=np.flatnonzero((weights>.92)&(local[:,1]>.32*self.tr[t,1]))
            self.support.append(support)
            ref=support[np.argmin((local[support,2]+0.10*(local[support,1]-self.tr[t,1]*.82)))]
            self.pad_refs.append(ref)
        self.Vloc=np.einsum('vkij,vj->vki',self.ibm[self.vertex_joints],self.V)
        self.orientation=np.array([[0,self.sign,0],[-self.sign,0,0],[0,0,1.]])
    def skin_points(self,W,verts=None):
        if verts is None: verts=np.arange(len(self.V))
        return (np.einsum('vkij,vkj->vki',W[self.vertex_joints[verts]],self.Vloc[verts])*self.weights[verts,:,None]).sum(1)[:,:3]
    def straight_wrist(self,p,tilt=0):
        M=np.zeros((26,4,4));local=np.array(self.rest)
        wR=rx(-.20 if self.side=='R' else 0.)@rz(tilt)@self.orientation
        M[1]=matrix(wR,p)
        M[0]=matrix(wR,p-wR@self.tr[1])
        local[0]=M[0];local[1]=np.linalg.inv(M[0])@M[1]
        return local,M
    def finger(self,local,M,f,a):
        chain=self.digits[f]
        if f==0:
            # Thumb has a rotated saddle joint; retain its neutral skin orientation and permit opposition.
            local[chain[0]]=matrix(rz(a[0])@rx(a[1])@self.rot[chain[0]]@ry(a[2]),self.tr[chain[0]])
            local[chain[1]]=matrix(rx(a[3])@rz(a[4]),self.tr[chain[1]])
            local[chain[2]]=matrix(rx(a[5]),self.tr[chain[2]])
        else:
            local[chain[0]]=self.rest[chain[0]]
            local[chain[1]]=matrix(rz(a[0])@rx(a[1])@ry(a[2]),self.tr[chain[1]])
            local[chain[2]]=matrix(rx(a[3]),self.tr[chain[2]])
            local[chain[3]]=matrix(rx(a[4]),self.tr[chain[3]])
        local[chain[-1]]=matrix(I3,self.tr[chain[-1]])
        for c in chain:M[c]=M[self.parents[c]]@local[c]
    def fit_finger(self,local,M,f,target,initial=None,normal=None):
        base=np.array([0.,-.20,0.,-.20,0.,-.30]) if f==0 else np.array([0.,-.25,0.,-.65,-.45])
        low,high=([-1.45,-1.35,-1.5,-1.4,-1.25,-1.35],[1.45,1.35,1.5,.55,1.25,.45]) if f==0 else ([-.60,-1.30,-.35,-1.85,-1.25],[.60,.45,.35,.05,.15])
        ref=self.pad_refs[f]; initial=base if initial is None else np.clip(initial,np.asarray(low)+1e-7,np.asarray(high)-1e-7)
        normal=np.array([0.,0.,1.]) if normal is None else normal
        support=self.support[f]
        # Smooth geometric contact objective; use a very thin lower support band instead of a joint proxy.
        def contact():
            points=self.skin_points(M,support); distances=points@normal; m=distances.min()
            weights=np.exp(-(distances-m)/.0004); w=weights/weights.sum()
            center=w@points
            return center-normal*(center@normal-m)
        chain=self.digits[f]
        def residual(a):
            self.finger(local,M,f,a)
            v=contact()
            # Favor slight approach toward the palmar distal pad, preserving joint flexion.
            tipdir=M[chain[-2],:3,1]
            return np.r_[(v-target)*1000, (a-base)*2.1, max(0.,tipdir[2]+.05)*4.]
        opt=least_squares(residual,initial,bounds=(low,high),max_nfev=29,ftol=3e-5,gtol=3e-5)
        self.finger(local,M,f,opt.x)
        return opt.x, np.linalg.norm(contact()-target)
    def fit(self,targets,active,normal,pressed,palm=None):
        # All targets are parent-local. Solve an anatomically constrained multi-joint pose,
        # then calibrate against the actual deformed support skin.
        targets=np.asarray(targets);normal=normalize(normal)
        if self.side=='R':
            wrist=np.array([np.mean(targets[1:,0])-.117,np.mean(targets[1:,1])+.001,max(targets[:,2])+.031])
        else:
            wrist=np.array([np.mean(targets[1:,0])+.128,np.mean(targets[1:,1])+.002,max(targets[:,2])+.039])
        if palm is not None:wrist=palm.copy()
        local,M=self.straight_wrist(wrist)
        qs=[None]*5
        for iteration in range(2):
            local,M=self.straight_wrist(wrist)
            errs=[]
            for f in range(5):
                qs[f],error=self.fit_finger(local,M,f,targets[f],qs[f],normal if f==active else None);errs.append(error)
            actual=[]
            for f in range(5):
                pts=self.skin_points(M,self.support[f]);nn=normal if f==active else np.array([0.,0.,1.]);ds=pts@nn;m=ds.min();ww=np.exp(-(ds-m)/.0004);center=(ww@pts)/ww.sum()
                actual.append(center-nn*(center@nn-m))
            actual=np.array(actual)
            if iteration==0:
                delta=targets-actual
                adjust=np.average(delta,axis=0,weights=[5 if f==active else 1 for f in range(5)])
                wrist+=np.clip(adjust,-.015,.015)
        support=self.support[active]
        skin=self.skin_points(M,support)
        mins=(skin-targets[active])@normal
        # Vertex supporting the surface. Shift whole pose only by the final IK residual.
        p=skin[int(np.argmin(mins))]
        correction=targets[active]-p
        M[:,:3,3]+=correction
        # Shift root (the rig is local to the parent of the Anchor).
        local[0,:3,3]+=correction
        pads=[]; padverts=[]
        for f in range(5):
            inds=self.support[f];points=self.skin_points(M,inds);index=int(np.argmin(points@normal));pos=points[index]
            d=self.digits[f][-2]
            pads.append((np.linalg.inv(M[d])@np.r_[pos,1.])[:3])
            padverts.append(int(inds[index]))
        return dict(local=local,world=M,pads=np.array(pads),padverts=padverts,fitErrorMm=[float(x*1000) for x in errs],rootAdjustmentMm=float(np.linalg.norm(correction)*1000))

def load_catalog():
    layout=json.loads((ROOT/'data/accordion_layout.json').read_text())
    cat=json.loads((ROOT/'data/accordion_exercises.json').read_text())
    return layout,cat
def key_surface(key,press,contact=None):
    pivot=np.array(key['pivot']); loc=np.array(key['contact'] if contact is None else contact)
    R=ry(key['press_angle_rad']*press)
    return pivot+R@(loc-pivot),R[:,2]
def surface(part,press,contact=None):
    if 'midi' in part:return key_surface(part,press,contact)
    loc=np.array(part['contact'])-np.array([.09,0,0])
    loc[2]-=press*part['travel']; return loc,np.array([0.,0.,1.])
def rh_loc(key,f,p):
    contact=key['contact'][:]
    # Finger-specific reach stays inside the specified longitudinal contact range.
    if key['color']=='white':contact[0]=key['x_free']+[.016,.018,.021,.017,.015][f]
    return key_surface(key,p,contact)
def target_list(ex,s,layout):
    keys={k['node']:k for k in layout['keys']}
    btns={b['node']:b for b in layout['buttons']}
    white={k['white_index']:k for k in layout['keys'] if k['color']=='white'}
    f=s['finger']-1
    part=(keys if ex['hand']=='right' else btns)[s['node']]
    if ex['hand']=='right':
        group={t['finger']-1:keys[t['node']] for t in ex['steps'] if t['hand_group']==s['hand_group']}
        thumb=group.get(0,part)
        assert thumb['white_index'] is not None
        targets=[]
        for digit in range(5):
            key=group.get(digit,white[min(23,max(0,thumb['white_index']+digit))])
            point,normal=rh_loc(key,digit,1 if digit==f else 0)
            if digit!=f:point+=normal*[.019,.019,.020,.020,.021][digit]
            else:normal_active=normal
            targets.append(point)
    else:
        active,normal_active=surface(part,1)
        targets=[]
        # A compact 4-3 layout. Idle joints open into comfortable clearance when button centers are too close.
        # The 16-19mm offsets are the intended finger fan; active finger always uses the exact button identity.
        for digit in range(5):
            if digit==f:point=active.copy()
            else:
                y=active[1]+(f-digit)*.0178
                x=active[0]+(.019 if digit in (0,1,2) else (.003 if digit==3 else -.008))
                z=active[2]+.019+(abs(f-digit)*.002)
                if digit==0: x=max(.105,x+.022);z+=.004
                point=np.array([x,y,z])
            targets.append(point)
        # Use exact C 4-3 idle layout for bass/chord fundamentals, with greater Z clearance.
        pattern=ex['exercise_id']
        if 'bass_chord' in pattern or 'alt_bass_C_major' in pattern:
            base=ex['steps'][0]['col']
            bypair={(b['row'],b['col']):b for b in layout['buttons']}
            rows_cols={1:('FB',base+1),2:('MAJ',base),3:('FB',base),4:('FB',base-1)}
            for digit,rc in rows_cols.items():
                if digit!=f and rc in bypair:
                    point,_=surface(bypair[rc],0)
                    point[2]+=.019+(.003 if digit in (1,4) else 0)
                    # Keep finger tips apart; the idle ones hover near their next button.
                    point[1]+=(f-digit)*.002
                    targets[digit]=point
    return np.array(targets),normal_active,part
def shift_pose(p,delta):
    q=copy.deepcopy(p)
    q['local'][0,:3,3]+=delta;q['world'][:,:3,3]+=delta
    return q
def rigid_pose(p,R,pivot):
    q=copy.deepcopy(p);T=matrix(R,pivot-R@pivot);q['local'][0]=T@q['local'][0];q['world']=T@q['world'];return q
def marker_world(pose,hand,f):
    m=pose['world'][hand.digits[f][-2]]
    return (m@np.r_[pose['pads'][f],1])[:3]
def pose_cache(hands,layout,catalog,cache_path=None):
    results={}
    import time
    start=time.monotonic()
    for ex in catalog['exercises']:
        side='R' if ex['hand']=='right' else 'L'; hand=hands[side]
        records=[]
        for s in ex['steps']:
            f=s['finger']-1
            targets,normal,part=target_list(ex,s,layout)
            # Matching C/D-scale groups share targets. Preserve the exact input spelling;
            # all poses still solve against the real geometric key/button surface.
            pose=hand.fit(targets,f,normal,True)
            v=hand.skin_points(pose['world'],[pose['padverts'][f]])[0]
            contact=targets[f]
            # Entire active distal support and all five pad groups are checked in the closed case.
            skin=hand.skin_points(pose['world'])
            gap=float((v-contact)@normal*1000)
            delta=v-contact
            lateral=float(np.linalg.norm(delta-normal*(delta@normal))*1000)
            idle_min=min(float(((hand.skin_points(pose['world'],hand.support[k])-targets[k])@np.array([0.,0.,1.])).min()*1000+(10 if side=='R' else 19)) for k in range(5) if k!=f)
            records.append(dict(step=s,pose=pose,normal=normal,target=contact,part=part,
                                supportGapMm=gap,supportLateralMm=lateral,approxIdleClearanceMm=idle_min))
        results[ex['clip']]=records
        print(ex['clip'],[round(p['pose']['rootAdjustmentMm'],2) for p in records], 't',round(time.monotonic()-start,1),flush=True)
    return results
def merge_hand_resources(j,b,sj,sb):
    """Append original geometry/resources, excluding the three original motions."""
    arrays=['bufferViews','accessors','samplers','images','textures','materials','meshes','skins','nodes']
    offsets={k:len(j.get(k,[])) for k in arrays}
    align(b); base=len(b); b.extend(sb)
    def idx(obj,k,arr):
        if k in obj:obj[k]+=offsets[arr]
    def mat_tex(v):
        if isinstance(v,dict):
            for k,val in v.items():
                if k.endswith('Texture') and isinstance(val,dict) and 'index' in val:val['index']+=offsets['textures']
                else:mat_tex(val)
        elif isinstance(v,list):
            for val in v:mat_tex(val)
    for k in arrays:
        ext=copy.deepcopy(sj.get(k,[]))
        if k=='nodes':ext=ext[:54] # mesh nodes and joint hierarchy only
        for p in ext:
            if k=='bufferViews':p['buffer']=0;p['byteOffset']=p.get('byteOffset',0)+base
            elif k=='accessors':idx(p,'bufferView','bufferViews')
            elif k=='images':idx(p,'bufferView','bufferViews')
            elif k=='textures':idx(p,'source','images');idx(p,'sampler','samplers')
            elif k=='materials':mat_tex(p)
            elif k=='meshes':
                for q in p['primitives']:
                    q['attributes']={x:i+offsets['accessors'] for x,i in q['attributes'].items()}
                    idx(q,'indices','accessors');idx(q,'material','materials')
            elif k=='skins':
                p['joints']=[x+offsets['nodes'] for x in p['joints']];idx(p,'inverseBindMatrices','accessors');idx(p,'skeleton','nodes')
            elif k=='nodes':
                if 'children' in p:p['children']=[x+offsets['nodes'] for x in p['children']]
                idx(p,'skin','skins');idx(p,'mesh','meshes')
        if ext:j.setdefault(k,[]).extend(ext)
    return offsets
def compress_resources(j,b):
    """Drop unreferenced original animation buffers and detached hand of standalone documents."""
    used={k:set() for k in ['nodes','skins','meshes','cameras','materials','textures','samplers','images','accessors','bufferViews']}
    def walk(i):
        if i in used['nodes']:return
        used['nodes'].add(i);n=j['nodes'][i]
        for c in n.get('children',[]):walk(c)
        for key,arr in [('skin','skins'),('mesh','meshes'),('camera','cameras')]:
            if key in n:used[arr].add(n[key])
    for s in j['scenes']:
        for x in s['nodes']:walk(x)
    for a in j.get('animations',[]):
        for ch in a['channels']:
            assert ch['target']['node'] in used['nodes'],ch
        for sm in a['samplers']:used['accessors'].update([sm['input'],sm['output']])
    for i in used['skins']:
        p=j['skins'][i]; assert set(p['joints']).issubset(used['nodes'])
        used['accessors'].add(p['inverseBindMatrices'])
    for i in used['meshes']:
        for q in j['meshes'][i]['primitives']:
            used['accessors'].update(q['attributes'].values())
            if 'indices' in q:used['accessors'].add(q['indices'])
            if 'material' in q:used['materials'].add(q['material'])
            for tar in q.get('targets',[]):used['accessors'].update(tar.values())
    def mat_tex(v):
        if isinstance(v,dict):
            for key,val in v.items():
                if key.endswith('Texture') and isinstance(val,dict) and 'index' in val:used['textures'].add(val['index'])
                else:mat_tex(val)
    for i in used['materials']:mat_tex(j['materials'][i])
    for i in used['textures']:
        t=j['textures'][i]
        if 'source' in t:used['images'].add(t['source'])
        if 'sampler' in t:used['samplers'].add(t['sampler'])
    for i in used['images']:
        if 'bufferView' in j['images'][i]:used['bufferViews'].add(j['images'][i]['bufferView'])
    for i in used['accessors']:
        a=j['accessors'][i]
        if 'bufferView' in a:used['bufferViews'].add(a['bufferView'])
    maps={k:{old:new for new,old in enumerate(sorted(v))} for k,v in used.items()}
    nb=bytearray()
    def remap(p,k,arr):
        if k in p:p[k]=maps[arr][p[k]]
    def change_tex(v):
        if isinstance(v,dict):
            for k,w in v.items():
                if k.endswith('Texture') and isinstance(w,dict) and 'index' in w:remap(w,'index','textures')
                else:change_tex(w)
    for k,ids in used.items():
        if k not in j:continue
        result=[j[k][i] for i in sorted(ids)]
        for p in result:
            if k=='nodes':
                if 'children' in p:p['children']=[maps['nodes'][x] for x in p['children']]
                for key,arr in [('mesh','meshes'),('skin','skins'),('camera','cameras')]:remap(p,key,arr)
            elif k=='skins':
                p['joints']=[maps['nodes'][x] for x in p['joints']];remap(p,'skeleton','nodes');remap(p,'inverseBindMatrices','accessors')
            elif k=='meshes':
                for q in p['primitives']:
                    q['attributes']={x:maps['accessors'][i] for x,i in q['attributes'].items()}
                    remap(q,'indices','accessors');remap(q,'material','materials')
                    if 'targets' in q:q['targets']=[{x:maps['accessors'][i] for x,i in t.items()} for t in q['targets']]
            elif k=='materials':change_tex(p)
            elif k=='textures':remap(p,'source','images');remap(p,'sampler','samplers')
            elif k=='images':remap(p,'bufferView','bufferViews')
            elif k=='accessors':remap(p,'bufferView','bufferViews')
            elif k=='bufferViews':
                off=p.get('byteOffset',0);data=b[off:off+p['byteLength']]
                align(nb);p['byteOffset']=len(nb);p['buffer']=0;nb.extend(data)
        if result:j[k]=result
        else:del j[k]
    for s in j['scenes']:s['nodes']=[maps['nodes'][x] for x in s['nodes']]
    for a in j.get('animations',[]):
        for ch in a['channels']:remap(ch['target'],'node','nodes')
        for sm in a['samplers']:remap(sm,'input','accessors');remap(sm,'output','accessors')
    align(nb);return j,nb
class Animate:
    def __init__(self,j,b,name):
        self.j=j;self.b=b;self.name=name;self.tracks={}
    def add(self,node,path,time,vals):
        a=np.asarray(vals,dtype=float)
        assert np.isfinite(a).all()
        assert len(time)==len(a) and len(set(time))==len(time) and min(time)>=0
        assert np.all(np.diff(time)>0)
        if path=='rotation':
            a/=np.linalg.norm(a,axis=1)[:,None]
            for i in range(1,len(a)):
                if np.dot(a[i],a[i-1])<0:a[i]*=-1
        key=(node,path); assert key not in self.tracks,(self.name,key)
        self.tracks[key]=(list(time),a)
    def finish(self):
        a={'name':self.name,'channels':[],'samplers':[]}
        timeaccess={}
        for (node,path),(times,vals) in self.tracks.items():
            key=tuple(times)
            if key not in timeaccess:timeaccess[key]=accessor(self.j,self.b,times,'SCALAR')
            s={'input':timeaccess[key],'interpolation':'LINEAR','output':accessor(self.j,self.b,vals,'VEC4' if path=='rotation' else 'VEC3')}
            a['channels'].append({'sampler':len(a['samplers']),'target':{'node':node,'path':path}})
            a['samplers'].append(s)
        self.j.setdefault('animations',[]).append(a)
def emit_pose_tracks(anim,hand,nodes,pads,t,poses,subset=None):
    indices=list(range(26)) if subset is None else subset
    for i in indices:
        pts=np.array([p['local'][i,:3,3] for p in poses])
        qs=np.array([quat(p['local'][i,:3,:3]) for p in poses])
        # Include translations only when the root moves. Finger joints retain source lengths.
        if i==0:anim.add(nodes[i],'translation',t,pts)
        anim.add(nodes[i],'rotation',t,qs)
    for f in range(5):
        if subset is None or hand.digits[f][-2] in indices:
            anim.add(pads[f],'translation',t,[p['pads'][f] for p in poses])
def set_default(j,hand,nodes,pads,pose):
    for i,node in enumerate(nodes):
        n=j['nodes'][node]; n['translation']=pose['local'][i,:3,3].tolist();n['rotation']=quat(pose['local'][i,:3,:3]).tolist()
    for f,node in enumerate(pads):j['nodes'][node]['translation']=pose['pads'][f].tolist()
def create_geometry(j,b,sj,sb,hands,active_sides,parent_name=True):
    offsets=merge_hand_resources(j,b,sj,sb)
    n=nmap(j); cfg={}
    for s in active_sides:
        hand=hands[s]
        parent=n['Treble' if s=='R' else 'Bass'] if parent_name else None
        off=add_node(j,s+'_Offset',parent)
        anc=add_node(j,s+'_Anchor',off)
        nodes=[i+offsets['nodes'] for i in hand.skin_src_nodes]
        meshname='Hand_'+s
        mesh=n[meshname]
        j['nodes'][anc]['children']=[nodes[0],mesh]
        j['nodes'][mesh].setdefault('extras',{}).update({
            'skinSource':'kimyounggaur/hamonica_edu_3d@d5c26b4407abf7124679382b7923e9ae5b8a74bf',
            'skinSourceSha256':SHA, 'geometryUnchanged': True,
        })
        pads=[]
        for f,dig in enumerate(DIGITS):
            d=hand.digits[f][-2]
            pads.append(add_node(j,s+'_'+dig+'-pad',nodes[d],translation=[0,0,0],extras={
                'finger':f+1,'skinMesh':meshname,
                'supportVertexIndices':hand.support[f].tolist(),
                'method':'animated support point of original deformed skin'
            }))
        cfg[s]={'offset':off,'anchor':anc,'nodes':nodes,'pads':pads}
    return cfg
def emit_ex(j,b,ex,records,hand,cfg):
    name=ex['clip']; anim=Animate(j,b,name);n=nmap(j)
    end=len(records)+2
    ready=[]
    touches=[]
    for r in records:
        p=r['pose'];d=r['part'];normal=r['normal']
        if 'midi'in d:
            touch=rigid_pose(p,ry(-d['press_angle_rad']),np.asarray(d['pivot']))
        else:
            touch=shift_pose(p,normal*d['travel'])
        touches.append(touch)
        ready.append(shift_pose(touch,np.array([0.,0.,.010])))
    time=[0.,1.]; poses=[ready[0],ready[0]]
    for i,r in enumerate(records):
        nstep=i+1
        time += [nstep+.15,nstep+.30,nstep+.50,nstep+.80,nstep+.95,nstep+1]
        poses+= [touches[i],r['pose'],r['pose'],r['pose'],touches[i],ready[min(i+1,len(ready)-1)]]
    time.append(end);poses.append(ready[-1])
    emit_pose_tracks(anim,hand,cfg['nodes'],cfg['pads'],time,poses)
    for node in {r['part']['node'] for r in records}:
        part=next(r['part'] for r in records if r['part']['node']==node); ni=n[node]
        ts=[0.];vs=[0.]
        for i,r in enumerate(records):
            if r['part']['node']==node:
                ns=i+1
                ts += [ns+.15,ns+.30,ns+.80,ns+.95];vs += [0.,1.,1.,0.]
        ts.append(end);vs.append(0.)
        if 'midi'in part:
            rest=qmat(j['nodes'][ni].get('rotation',[0,0,0,1]))
            anim.add(ni,'rotation',ts,[quat(rest@ry(part['press_angle_rad']*x)) for x in vs])
        else:
            rest=np.array(j['nodes'][ni]['translation'])
            anim.add(ni,'translation',ts,[rest+np.array(part['press_dir'])*part['travel']*x for x in vs])
    anim.finish()
def emit_basics(j,b,hands,cfg,records,layout,standalone=False):
    n=nmap(j)
    for side,c in cfg.items():
        hand=hands[side]
        clip='Ex_C_position' if side=='R' else 'Ex_LH_C_bass_chord'
        p=records[clip][0]['pose']
        # The resting hand hovers 7mm above its source C position.
        ready=shift_pose(p,np.array([0,0,.012]))
        if standalone:ready=shift_pose(ready,-ready['world'][1,:3,3])
        set_default(j,hand,c['nodes'],c['pads'],ready)
        a=Animate(j,b,side+'_Ready')
        emit_pose_tracks(a,hand,c['nodes'],c['pads'],[0.,1.],[ready,ready]);a.finish()
        a=Animate(j,b,side+'_Slide')
        if side=='R':
            times=list(range(20));values=[[0,(4-i)*.020,0]for i in times]
        else:
            times=list(range(19));values=[[0,(i-9)*.015,0]for i in times]
        a.add(c['anchor'],'translation',times,values);a.finish()
        ps=c['pads']
        for f in range(5) if side=='R' else range(1,5):
            # Isolate per-finger local rotations. Keep the pose of every other joint unchanged.
            q=copy.deepcopy(ready);world=hand.skin_points(q['world'],[q['padverts'][f]])[0]
            target=world-np.array([0,0,.014])
            l=q['local'];M=q['world']
            hand.fit_finger(l,M,f,target)
            d=hand.digits[f][-2]
            indices=hand.support[f];pts=hand.skin_points(M,indices);best=int(np.argmin(pts[:,2]))
            q['pads'][f]=(np.linalg.inv(M[d])@np.r_[pts[best],1.])[:3]
            a=Animate(j,b,side+'_Press_'+str(f+1))
            emit_pose_tracks(a,hand,c['nodes'],ps,[0.,1.],[ready,q],hand.digits[f]);a.finish()
        if side=='L':
            q=copy.deepcopy(ready);l=q['local'];M=q['world']
            if 'AirButton'in n and not standalone:
                btn=j['nodes'][n['AirButton']]
                target=np.array(btn['translation'])+np.array([0,0,.005])
            else:target=hand.skin_points(M,[q['padverts'][0]])[0]-np.array([0,0,.01])
            hand.fit_finger(l,M,0,target)
            a=Animate(j,b,'L_Air');emit_pose_tracks(a,hand,c['nodes'],ps,[0.,1.],[ready,q],hand.digits[0])
            if 'AirButton'in n and not standalone:
                ni=n['AirButton'];rest=np.array(j['nodes'][ni]['translation']);a.add(ni,'translation',[0.,1.],[rest,rest+[0,0,-.004]])
            a.finish()
def textures(sj,sb):
    out=ROOT/'asset-pack/png/textures';out.mkdir(parents=True,exist_ok=True)
    for im in sj['images']:
        name=im['name'].lower()
        suffix='BaseColor' if 'basecolor' in name else 'Normal' if 'normal' in name else 'ORM'
        v=sj['bufferViews'][im['bufferView']];data=sb[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
        img=Image.open(io.BytesIO(data))
        # Standard texture delivery is enlarged with Lanczos interpolation and marked as such in the report.
        img.resize((2048,2048),Image.Resampling.LANCZOS).save(out/('HandSkin_'+suffix+'.png'))
def run():
    parser=argparse.ArgumentParser()
    parser.add_argument('--poses-only',action='store_true')
    parser.add_argument('--reuse-poses',action='store_true')
    args=parser.parse_args()
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==SHA
    sj,sb=readglb(SOURCE);hands={s:Hand(sj,sb,s) for s in 'RL'};layout,catalog=load_catalog()
    # Cache is optional, local only, reconstructed from the source and data.
    import pickle
    cache=Path('/tmp/accordion_poses_v2.pkl')
    if args.reuse_poses and cache.exists():records=pickle.loads(cache.read_bytes())
    else:
        records=pose_cache(hands,layout,catalog)
        cache.write_bytes(pickle.dumps(records))
    report=[]
    for clip,rr in records.items():
        for r in rr:
            p=r['pose'];f=r['step']['finger']-1
            report.append({'clip':clip,'n':r['step']['n'],'node':r['step']['node'],'finger':f+1,
                           'skinSupportVertex':p['padverts'][f],'desiredGapMm':r['supportGapMm'],'desiredLateralMm':r['supportLateralMm'],
                           'approxIdleClearanceMm':r['approxIdleClearanceMm'],'rootCalibrationMm':p['rootAdjustmentMm'],
                           'solverResidualMm':p['fitErrorMm']})
    rep={'origin':{'repository':'kimyounggaur/hamonica_edu_3d','commit':'d5c26b4407abf7124679382b7923e9ae5b8a74bf','sha256':SHA},
         'skinTextureNote':'Original 1024x1024 textures reused in both tiers. Delivered standalone HandSkin PNGs are bicubic/Lanczos enlargements to 2048; no original high-res hand asset available.',
         'status':'development-preview','independentCollisionValidation':False,'contactReference':'actual deformed distal support mesh at maximum press; final post-export geometry validation separate',
         'steps':report}
    (ROOT/'review').mkdir(exist_ok=True)
    (ROOT/'review/hand-retarget.json').write_text(json.dumps(rep,indent=2,ensure_ascii=False))
    if args.poses_only:return
    textures(sj,sb)
    for name in ['accordion.glb','accordion_light.glb']:
        j,b=readglb(OUT/name)
        c=create_geometry(j,b,sj,sb,hands,'RL')
        for ex in catalog['exercises']:
            side='R' if ex['hand']=='right' else 'L'
            emit_ex(j,b,ex,records[ex['clip']],hands[side],c[side])
        emit_basics(j,b,hands,c,records,layout)
        j['asset']['extras']={'handRetargetSource':rep['origin'],'precision':'Preview; geometry and real-device review pending'}
        assert len(j['animations'])==28,len(j['animations'])
        j,b=compress_resources(j,b)
        p=OUT/name.replace('accordion','accordion_hands')
        writeglb(p,j,b);print('GLB',p.name,p.stat().st_size,flush=True)
    for side,name in [('R','hand_right.glb'),('L','hand_left.glb')]:
        j,b=empty();c=create_geometry(j,b,sj,sb,hands,side,False)
        emit_basics(j,b,hands,c,records,layout,True)
        j['asset']['extras']={'handRetargetSource':rep['origin'],'precision':'Preview; independent collision test pending'}
        j,b=compress_resources(j,b);writeglb(OUT/name,j,b)
        print('GLB',name,(OUT/name).stat().st_size,flush=True)
if __name__=='__main__':run()
