#!/usr/bin/env python3
"""Independent model geometry, timeline and delivery inventory checks.

Measures geometry evaluated from the actual GLB buffers and animation tracks.
A successful geometric observation does not certify anatomy or instructional motion.
"""
import argparse
import hashlib
import json
import math
import struct
from pathlib import Path
import shutil
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'public/assets/accordion-3d-r1'
PACK = ROOT / 'asset-pack'
REVIEW = ROOT / 'review'
DATA = ROOT / 'data'
LAYOUT = json.loads((DATA / 'accordion_layout.json').read_text())
EXERCISES = json.loads((DATA / 'accordion_exercises.json').read_text())['exercises']
PARTS = {p['node']: p for p in LAYOUT['keys']+LAYOUT['buttons']}
CHANNEL = ['thumb','index-finger','middle-finger','ring-finger','pinky-finger']
EXPECTED = ['Bellows_Open',*[e['clip'] for e in EXERCISES],'R_Ready','L_Ready','R_Slide','L_Slide',*[f'R_Press_{n}' for n in range(1,6)],*[f'L_Press_{n}' for n in range(2,6)],'L_Air']
FILES = {'scene_light':'glb/accordion_hands_light.glb','scene':'glb/accordion_hands.glb','body_light':'glb/accordion_light.glb','body':'glb/accordion.glb','hand_right':'glb/hand_right.glb','hand_left':'glb/hand_left.glb'}
SHA = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
def magnitude(v): return float(np.linalg.norm(v))
def normalize(q): return q / max(np.linalg.norm(q), 1e-20)
def slerp(a,b,t):
    a,b=normalize(a),normalize(b)
    d=np.dot(a,b)
    if d<0:b,d=-b,-d
    if d>.9995:return normalize((1-t)*a+t*b)
    th=math.acos(np.clip(d,-1,1))
    return math.sin(th*(1-t))/math.sin(th)*a+math.sin(th*t)/math.sin(th)*b
def rotation(q):
    x,y,z,w=normalize(np.array(q,dtype=float))
    return np.array([[1-2*y*y-2*z*z,2*x*y-2*w*z,2*x*z+2*w*y],
                     [2*x*y+2*w*z,1-2*x*x-2*z*z,2*y*z-2*w*x],
                     [2*x*z-2*w*y,2*y*z+2*w*x,1-2*x*x-2*y*y]])
def transform(t,r,s):
    m=np.eye(4);m[:3,:3]=rotation(r)*np.array(s)[None,:];m[:3,3]=t
    return m
def point(m,v):
    return (m @ np.array([*v,1.]))[:3]
def axis_angle(axis,a):
    return np.r_[np.array(axis)*math.sin(a/2),math.cos(a/2)]
COMPONENTS={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
TYPES={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}
class GLB:
    def __init__(self,path):
        self.path=path
        dat=path.read_bytes(); assert dat[:4]==b'glTF' and struct.unpack_from('<I',dat,4)[0]==2
        assert struct.unpack_from('<I',dat,8)[0]==len(dat)
        pos=12; chunks={}
        while pos<len(dat):
            length, typ=struct.unpack_from('<I4s',dat,pos);pos+=8
            chunks[typ]=dat[pos:pos+length];pos+=length
        self.g=json.loads(chunks[b'JSON']);self.bin=chunks.get(b'BIN\x00',b'')
        self.nodes=self.g.get('nodes',[]);self.byname={}
        self.parent={}
        for i,n in enumerate(self.nodes):
            if 'name' in n:self.byname.setdefault(n['name'],[]).append(i)
            for j in n.get('children',[]):
                if j in self.parent:raise ValueError('multiple node parents')
                self.parent[j]=i
        self.access={};self.anim={}
        for a in self.g.get('animations',[]):
            name=a.get('name','')
            if name in self.anim:raise ValueError('duplicate clip '+name)
            self.anim[name]=a
        self.rest=self.pose({})
    def idx(self,n):
        ids=self.byname.get(n,[])
        if len(ids)!=1: raise ValueError('missing or duplicate '+n)
        return ids[0]
    def acc(self,i):
        if i in self.access:return self.access[i]
        a=self.g['accessors'][i];v=self.g['bufferViews'][a['bufferView']]
        dt=np.dtype(COMPONENTS[a['componentType']]);dim=TYPES[a['type']]
        offset=v.get('byteOffset',0)+a.get('byteOffset',0)
        stride=v.get('byteStride',dim*dt.itemsize)
        ar=np.ndarray((a['count'],dim),dtype=dt,buffer=self.bin,offset=offset,strides=(stride,dt.itemsize)).copy()
        if a.get('normalized',False) and dt.kind in ['u','i']:
            ar=np.maximum(ar.astype(float)/np.iinfo(dt).max,-1.)
        if 'sparse' in a:raise ValueError('sparse geometry not supported')
        self.access[i]=ar
        return ar
    def pose(self,clips):
        overrides={}
        for name,t in clips.items():
            anim=self.anim[name]
            for ch in anim['channels']:
                target=ch['target'];node=target.get('node');pa=target['path']
                if node is None: continue
                key=(node,pa)
                if key in overrides: raise ValueError('overlapping animation tracks: '+str(key))
                sm=anim['samplers'][ch['sampler']]
                ts=self.acc(sm['input']).ravel();vs=self.acc(sm['output']);inter=sm.get('interpolation','LINEAR')
                if inter=='CUBICSPLINE':
                    j=min(max(int(np.searchsorted(ts,t,'right')-1),0),len(ts)-1);k=min(j+1,len(ts)-1)
                    if j==k or t<=ts[j]: val=vs[3*j+1].astype(float)
                    else:
                        dt=ts[k]-ts[j];u=(t-ts[j])/dt
                        val=(2*u**3-3*u*u+1)*vs[3*j+1]+(u**3-2*u*u+u)*dt*vs[3*j+2]+(-2*u**3+3*u*u)*vs[3*k+1]+(u**3-u*u)*dt*vs[3*k]
                    if pa=='rotation':val=normalize(val)
                else:
                    j=min(max(int(np.searchsorted(ts,t,'right')-1),0),len(ts)-1);k=min(j+1,len(ts)-1)
                    u=0 if j==k or t<=ts[j] or inter=='STEP' else float((t-ts[j])/(ts[k]-ts[j]))
                    val=slerp(vs[j],vs[k],u) if pa=='rotation' else (1-u)*vs[j]+u*vs[k]
                overrides[key]=val
        loc=[]
        for i,n in enumerate(self.nodes):
            if 'matrix' in n:
                loc.append(np.array(n['matrix']).reshape(4,4).T);continue
            loc.append(transform(overrides.get((i,'translation'),n.get('translation',[0,0,0])),
                overrides.get((i,'rotation'),n.get('rotation',[0,0,0,1])),overrides.get((i,'scale'),n.get('scale',[1,1,1]))))
        world={}
        def solve(i):
            if i not in world:world[i]=solve(self.parent[i]) @ loc[i] if i in self.parent else loc[i]
            return world[i]
        for i in range(len(self.nodes)):solve(i)
        return world
    def descendants(self,i):
        yield i
        for j in self.nodes[i].get('children',[]):yield from self.descendants(j)
    def is_under(self,i,ancestor):
        while i in self.parent:
            i=self.parent[i]
            if i==ancestor:return True
        return False
    def vertices_mesh(self,i,world):
        """Use actual inverse-bind weights to evaluate skinned primitive positions."""
        n=self.nodes[i]
        for primitive in self.g['meshes'][n['mesh']]['primitives']:
            attr=primitive['attributes']
            v=self.acc(attr['POSITION']).astype(float);v=np.column_stack((v,np.ones(len(v))))
            if 'skin' in n and 'JOINTS_0' in attr and 'WEIGHTS_0' in attr:
                sk=self.g['skins'][n['skin']]
                ib=np.array(self.acc(sk['inverseBindMatrices'])).reshape(-1,4,4).transpose(0,2,1) if 'inverseBindMatrices' in sk else np.repeat(np.eye(4)[None],len(sk['joints']),axis=0)
                mat=np.array([world[j] @ ib[k] for k,j in enumerate(sk['joints'])])
                out=np.zeros((len(v),4))
                suffix=0
                while f'JOINTS_{suffix}' in attr and f'WEIGHTS_{suffix}' in attr:
                    ji=self.acc(attr[f'JOINTS_{suffix}']).astype(int);we=self.acc(attr[f'WEIGHTS_{suffix}']).astype(float)
                    for k in range(ji.shape[1]):
                        out+=np.einsum('nij,nj->ni',mat[ji[:,k]],v)*we[:,k,None]
                    suffix+=1
            else:out=v @ world[i].T
            yield out[:,:3]
    def triangles(self):
        total=0
        for n in self.nodes:
            if 'mesh' not in n:continue
            for p in self.g['meshes'][n['mesh']]['primitives']:
                count=self.g['accessors'][p.get('indices',p['attributes']['POSITION'])]['count']
                if p.get('mode',4)==4: total+=count//3
                elif p['mode'] in [5,6]:total+=max(0,count-2)
        return total
    def length(self,name):
        return max(float(self.acc(s['input'])[-1,0]) for s in self.anim[name]['samplers'])
def inspect_body(model, integrated):
    errors=[];stats={}
    m=model
    if 'Bellows_Open' not in m.anim:errors.append('Bellows_Open missing')
    try:
        max_pivot=0
        max_contact_origin_error=0
        for p in PARTS.values():
            i=m.idx(p['node']); parent=m.idx('Treble' if 'midi' in p else 'Bass')
            if not m.is_under(i,parent):errors.append(p['node']+' inconsistent parent')
            piv=p['pivot'] if 'midi' in p else [p['x'],p['y'],p['board_z']]
            error=magnitude(m.rest[i][:3,3]-np.array(piv))*1000
            max_pivot=max(max_pivot,error)
            # Buttons may intentionally be pivoted at top; moving transform is what matters.
            if 'midi' in p and error>.1:errors.append(p['node']+' pivot error '+str(round(error,4)))
            if 'midi' not in p:
                e=magnitude((m.rest[i][:3,3]-np.array(piv))[:2])*1000
                if e>.1:errors.append(p['node']+' XY error '+str(round(e,4)))
            kids=[j for j in m.descendants(i) if 'mesh' in m.nodes[j]]
            if not kids:errors.append(p['node']+' has no geometry')
            else:
                vs=np.concatenate([ar for j in kids for ar in m.vertices_mesh(j,m.rest)])
                dist=np.min(np.linalg.norm(vs-np.array(p['contact'])[None,:],axis=1))*1000
                max_contact_origin_error=max(max_contact_origin_error, float(dist))
                # Only validate written key plane height, top of rounded button through center.
                # Contact may be in the interior of a polygon, so don't use vertex distance as a pass criterion.
                if abs(float(vs[:,2].max())-p['top_z'])*1000>.12:
                    errors.append(p['node']+' top height differs: '+str(round(float(vs[:,2].max())*1000,4)))
        stats['maxNodePivotErrorMm']=round(max_pivot,6)
        stats['maxContactNearestVertexMm']=round(max_contact_origin_error,6)
        joints=[m.idx(x) for x in LAYOUT['bellows']['joints']]
        if any(m.parent.get(joints[k])!=joints[k-1] for k in range(1,len(joints))):
            errors.append('Bellows parent chain mismatch')
        if not m.is_under(m.idx('Bass'),joints[-1]):errors.append('Bass not under last joint')
        gaps=[]
        for s in LAYOUT['bellows']['samples']:
            w=m.pose({'Bellows_Open':s['t']})
            b=magnitude(w[joints[0]][:3,3]-w[joints[-1]][:3,3])*1000
            t=magnitude(point(w[joints[0]],[0,.486,0])-point(w[joints[-1]],[0,.486,0]))*1000
            gaps.append({'t':s['t'],'top_mm':round(t,4),'bottom_mm':round(b,4)})
            if abs(b-s['bottom_open_mm'])>1 or abs(t-s['top_open_mm'])>1:errors.append('bellows gap t='+str(s['t']))
        stats['bellows']=gaps
        if abs(m.length('Bellows_Open')-1)>1e-4:errors.append('Bellows_Open duration')
        for cam in ['Cam_Audience','Cam_Player','Cam_Keyboard','Cam_BassBoard','Cam_Bellows']:
            if 'camera' not in m.nodes[m.idx(cam)]:errors.append('camera missing '+cam)
        if not m.is_under(m.idx('Cam_BassBoard'),m.idx('Bass')):errors.append('BassBoard camera parent mismatch')
        if integrated:
            missing=set(EXPECTED)-set(m.anim)
            if missing:errors.append('missing clips: '+','.join(sorted(missing)))
            if len(m.anim)!=28:errors.append('integrated clip count '+str(len(m.anim)))
            for e in EXERCISES:
                if e['clip'] in m.anim and abs(m.length(e['clip'])-e['duration_s'])>.001:
                    errors.append(e['clip']+' duration mismatch')
    except Exception as e:errors.append(str(e))
    return errors,stats
def finger_id(m,hand,f):
    # Accept only explicit named pad markers. Do not infer which finger from a nearest mesh.
    return m.idx(hand+'_'+CHANNEL[f-1]+'-pad')
def conservative_face(part, qp):
    """Planar interior footprint; exclude rounded edges and black-key notches.
    qp is expressed in key's own rotating reference frame, anchored at contact.
    """
    if 'midi' not in part:return np.linalg.norm(qp[:,:2],axis=1)<=.0027
    half=.0055 if part['color']=='black' else .0095
    x=qp[:,0]+part['contact'][0]; y=qp[:,1]+part['y']
    mask=(x>=part['x_free']+.001)&(x<=part['x_grille']-.001)&(np.abs(y-part['y'])<=half-.001)
    if part['color']=='white':
        for black in LAYOUT['keys']:
            if black['color']=='black' and abs(part['y']-black['y'])<.02:
                mask &= ~((x>=black['x_free']-.001)&(np.abs(y-black['y'])<=.00615))
    return mask
def point_triangle_distance(x, triangles):
    a,b,c=triangles[:,0],triangles[:,1],triangles[:,2]
    ab=b-a;ac=c-a;n=np.cross(ab,ac)
    nn=np.einsum('ij,ij->i',n,n)
    good=nn>1e-20
    signed=np.einsum('ij,ij->i',x-a,n)
    proj=x-n*(signed/np.maximum(nn,1e-20))[:,None]
    d00=np.einsum('ij,ij->i',ab,ab);d01=np.einsum('ij,ij->i',ab,ac);d11=np.einsum('ij,ij->i',ac,ac)
    delta=proj-a;d20=np.einsum('ij,ij->i',delta,ab);d21=np.einsum('ij,ij->i',delta,ac)
    denom=np.maximum(d00*d11-d01*d01,1e-20)
    u=(d11*d20-d01*d21)/denom;v=(d00*d21-d01*d20)/denom
    inside=good&(u>=-1e-10)&(v>=-1e-10)&(u+v<=1+1e-10)
    d=np.full(len(triangles),np.inf)
    d[inside]=np.abs(signed[inside])/np.sqrt(nn[inside])
    for start,end in ((a,b),(b,c),(c,a)):
        edge=end-start;to=x-start
        r=np.clip(np.einsum('ij,ij->i',to,edge)/np.maximum(np.einsum('ij,ij->i',edge,edge),1e-20),0,1)
        d=np.minimum(d,np.linalg.norm(x-(start+r[:,None]*edge),axis=1))
    return float(d.min())
def actual_target_triangles(m,i,w):
    ts=[]
    for j in m.descendants(i):
        if 'mesh' not in m.nodes[j]:continue
        prim=m.g['meshes'][m.nodes[j]['mesh']]['primitives']
        mesh_arrays=list(m.vertices_mesh(j,w))
        for p,verts in zip(prim,mesh_arrays):
            if p.get('mode',4)!=4:continue
            ix=m.acc(p['indices']).ravel().astype(int) if 'indices' in p else np.arange(len(verts))
            ts.append(verts[ix.reshape(-1,3)])
    return np.concatenate(ts)
def full_skin_faces(m, w, verts, parts):
    hits=[]
    for part in parts:
        pi=m.idx(part['node']);cp=point(np.linalg.inv(m.rest[pi]),part['contact']);ct=point(w[pi],cp)
        if magnitude(verts.mean(axis=0)-ct)>.22:continue
        qp=(verts-ct) @ np.linalg.inv(w[pi][:3,:3]).T
        mask=conservative_face(part,qp)
        if mask.any():hits.append((float(qp[mask,2].min())*1000,part['node']))
    return sorted(hits)
def continuous_actuation(m, sha):
    """Inspect every actuation track at 60Hz + exact event times.
    Check interpolation values rather than just keyframe locations. Other
    transform tracks are required to be finite and have their normalised
    rotation keys. The skin report separately records whole-mesh static faces.
    """
    reports=[]
    for ex in EXERCISES:
        name=ex['clip'];duration=ex['duration_s']
        row={'modelSha256':sha,'clip':name,'samples':0,'maxActuationResidual':None,'errors':[]}
        if name not in m.anim:
            row['errors'].append('missing clip');reports.append(row);continue
        a=m.anim[name];act={};anims=set()
        for ch in a['channels']:
            target=ch['target'];i=target.get('node');path=target['path'];nm=m.nodes[i].get('name','')
            key=(i,path)
            if key in anims:row['errors'].append('duplicate track '+str(key))
            anims.add(key)
            if nm.startswith('Bellows_'):row['errors'].append('exercise clip drives Bellows '+nm)
            sm=a['samplers'][ch['sampler']];ts=m.acc(sm['input']).ravel();ar=m.acc(sm['output'])
            if not np.isfinite(ts).all() or not np.isfinite(ar).all() or np.any(np.diff(ts)<=0):row['errors'].append('non-finite/non-increasing track '+nm+':'+path)
            if path=='rotation' and sm.get('interpolation','LINEAR')!='CUBICSPLINE' and np.max(np.abs(np.linalg.norm(ar,axis=1)-1))>2e-4:row['errors'].append('unnormalized quaternion '+nm)
            if nm in PARTS:
                if nm in act:row['errors'].append('multiple key/button tracks '+nm)
                act[nm]=(path,ts,ar,sm.get('interpolation','LINEAR'))
        targets={x['node'] for x in ex['steps']}
        if set(act)!=targets:row['errors'].append('wrong actuator targets '+str(set(act)^targets))
        times=sorted(set(np.r_[np.arange(60*duration+1)/60,[s['n']+off for s in ex['steps'] for off in [.15,.30,.80,.95,1.]]]))
        row['samples']=len(times);maxerr=0;overlap=0
        for t in times:
            active=0
            for nm,(path,ts,ar,inter) in act.items():
                idx=m.idx(nm);p=PARTS[nm];node=m.nodes[idx]
                if inter not in ('LINEAR','STEP'):
                    if 'unsupported actuator interpolation' not in row['errors']:row['errors'].append('unsupported actuator interpolation')
                    continue
                j=min(max(int(np.searchsorted(ts,t,'right')-1),0),len(ts)-1);k=min(j+1,len(ts)-1)
                u=0 if j==k or t<=ts[j] or inter=='STEP' else float((t-ts[j])/(ts[k]-ts[j]))
                expect=0
                for st in ex['steps']:
                    if st['node']!=nm:continue
                    d=t-st['n']
                    if .15<d<.30:expect=max(expect,(d-.15)/.15)
                    elif .30<=d<=.80:expect=1
                    elif .80<d<.95:expect=max(expect,(.95-d)/.15)
                if 'midi' in p and path=='rotation':
                    val=slerp(ar[j],ar[k],u)
                    base=rotation(node.get('rotation',[0,0,0,1]))
                    rel=base.T@rotation(val)
                    angle=math.atan2(rel[0,2],rel[0,0])
                    fraction=angle/p['press_angle_rad']
                    err=abs((fraction-expect)*p['press_angle_rad'])*(p['x_free']-p['pivot'][0])*-1000
                elif 'midi' not in p and path=='translation':
                    val=(1-u)*ar[j]+u*ar[k]
                    delta=val-np.array(node.get('translation',[0,0,0]))
                    fraction=np.dot(delta,np.array(p['press_dir']))/p['travel']
                    err=magnitude(delta-np.array(p['press_dir'])*expect*p['travel'])*1000
                else:
                    if 'incorrect actuator property' not in row['errors']:row['errors'].append('incorrect actuator property')
                    continue
                active+=int(fraction>1e-3)
                maxerr=max(maxerr,float(err))
            overlap+=int(active>1)
        row['maxActuationResidualMm']=round(maxerr,6);row['overlappingActuationFrames']=overlap
        if maxerr>.05:row['errors'].append('actuator timing/travel mismatch')
        if overlap:row['errors'].append('more than one target active simultaneously')
        row['status']='pass' if not row['errors'] else 'held'
        reports.append(row)
    return reports
def measure_poses(m,sha):
    rows=[]
    for e in EXERCISES:
        for s in e['steps']:
            for openness in (0,.5,1):
                row={'modelSha256':sha,'clip':e['clip'],'n':s['n'],'openness':openness,'node':s['node'],'finger':s['finger'],
                     'normalGapMm':None,'lateralMm':None,'idleGapMm':None,'penetrationMm':None,'status':'held'}
                try:
                    w=m.pose({'Bellows_Open':openness,e['clip']:s['n']+.5})
                    p=PARTS[s['node']];i=m.idx(s['node']);pre='R' if e['hand']=='right' else 'L'
                    pad_i=finger_id(m,pre,s['finger'])
                    local_contact=point(np.linalg.inv(m.rest[i]),p['contact'])
                    target=point(w[i],local_contact)
                    nrm=normalize(w[i][:3,2])
                    pad=w[pad_i][:3,3]
                    displacement=pad-target
                    gap=float(np.dot(displacement,nrm))*1000
                    if 'midi' in p:
                        lat=abs(np.dot(displacement,normalize(w[i][:3,1])))*1000
                        xg=abs(np.dot(displacement,normalize(w[i][:3,0])))*1000
                    else:lat=magnitude(displacement-gap/1000*nrm)*1000;xg=None
                    row.update(markerNormalGapMm=round(gap,6),markerLateralMm=round(float(lat),6),markerLongitudinalMm=None if xg is None else round(float(xg),6))
                    # Actuation measured against the same model at the same bellows state and rest pose.
                    relaxed=m.pose({'Bellows_Open':openness})
                    relax_contact=point(relaxed[i],local_contact)
                    expected=(point(m.rest[i] @ transform([0,0,0],axis_angle(p['press_axis'],p['press_angle_rad']),[1,1,1]),local_contact)-np.array(p['contact'])) if 'midi' in p else np.array(p['press_dir'])*p['travel']
                    # Compare in part's own unpressed basis (key/pad follows moving bass body).
                    got=np.linalg.inv(relaxed[i][:3,:3]) @ (target-relax_contact)
                    exp=np.linalg.inv(m.rest[i][:3,:3]) @ expected
                    row['actuationErrorMm']=round(magnitude(got-exp)*1000,6)
                    anchor=m.idx(pre+'_Anchor')
                    hand_meshes=[]
                    for j,n in enumerate(m.nodes):
                        if 'skin' in n and 'mesh' in n:
                            joint_names=[m.nodes[k].get('name','') for k in m.g['skins'][n['skin']]['joints']]
                            if any(z.startswith(pre+'_') for z in joint_names):
                                hand_meshes.append(j)
                    if not hand_meshes:
                        row['reason']='No corresponding skinned hand mesh; only marker and key/button actuation measured.'
                    else:
                        # Skin source publishes the support-vertex identities of each distal pad.
                        # Evaluate all of those actual vertices with independent inverse binds.
                        extras=m.nodes[pad_i].get('extras',{})
                        meshname=extras.get('skinMesh')
                        if meshname:
                            j=m.idx(meshname)
                            vv=np.concatenate(list(m.vertices_mesh(j,w)))
                        else:
                            vv=np.concatenate([x for j in hand_meshes for x in m.vertices_mesh(j,w)])
                        support=extras.get('supportVertexIndices')
                        if support is None:
                            raise ValueError('explicit distal support vertices missing')
                        area=vv[np.asarray(support,dtype=int)]
                        rel=area-target; hg=rel@nrm
                        k=int(np.argmin(hg));sel=rel[k]
                        row['normalGapMm']=round(float(hg[k])*1000,6)
                        row['penetrationMm']=round(max(0,float(-hg.min())*1000),6)
                        row['lateralMm']=round(abs(float(sel@normalize(w[i][:3,1])))*1000 if 'midi' in p else magnitude(sel-nrm*float(sel@nrm))*1000,6)
                        row['skinNeighborhoodVertices']=len(area)
                        # Measure active actual skin point against the actual transformed
                        # target triangles as well as the canonical reference plane.
                        # C-button center dimple sits 0.21 mm below the rim.
                        tris=actual_target_triangles(m,i,w)
                        row['actualSurfaceGapMm']=round(point_triangle_distance(area[k],tris)*1000,6)

                        # For the other four fingers, independently find the signed clearance
                        # from their actual distal vertices to candidate playable top planes.
                        # Footprints are conservative rectangles/disks; detailed rounded edges,
                        # side collisions, and palm/forearm intersections still require review.
                        idle_clear=[];idle_hits=[]
                        hand_parts=LAYOUT['keys'] if pre=='R' else LAYOUT['buttons']
                        for f in range(1,6):
                            if f==s['finger']:continue
                            pidx=finger_id(m,pre,f);meta=m.nodes[pidx].get('extras',{})
                            sup=meta.get('supportVertexIndices')
                            if sup is None:raise ValueError('idle support vertices missing')
                            pts=vv[np.asarray(sup,dtype=int)]
                            for part in hand_parts:
                                pi=m.idx(part['node'])
                                cp=point(np.linalg.inv(m.rest[pi]),part['contact'])
                                ct=point(w[pi],cp)
                                # skip parts outside the maximum local footprint extent
                                if magnitude(pts.mean(axis=0)-ct) > (.10 if pre=='R' else .05):continue
                                qp=(pts-ct) @ np.linalg.inv(w[pi][:3,:3]).T
                                if pre=='R':
                                    width=.019 if part['color']=='white' else .011
                                    a=part['x_free']-part['contact'][0]
                                    b=part['x_grille']-part['contact'][0]
                                    mask=(qp[:,0]>=a)&(qp[:,0]<=b)&(np.abs(qp[:,1])<=width/2)
                                else:
                                    mask=np.linalg.norm(qp[:,:2],axis=1)<=.0036
                                if mask.any():
                                    lim=float(qp[mask,2].min())*1000
                                    idle_clear.append(lim)
                                    if lim<1.5:idle_hits.append({'finger':f,'node':part['node'],'gapMm':round(lim,5)})
                        if idle_clear:
                            row['idleGapMm']=round(min(idle_clear),6)
                            row['idlePlaneHits']=sorted(idle_hits,key=lambda hit:hit['gapMm'])[:4]
                        else:row['idleNote']='No idle support vertex projects to playable top footprint.'
                        full=full_skin_faces(m,w,vv,hand_parts)
                        row['wholeSkinPlanePenetrationMm']=round(max(0,-full[0][0]),6) if full else None
                        row['wholeSkinPlaneMinimum']=({'node':full[0][1],'gapMm':round(full[0][0],6)} if full else None)
                        other=[h for h in full if h[1]!=s['node']]
                        row['wholeSkinAdjacentMinimumMm']=round(other[0][0],6) if other else None
                        row['wholeSkinAdjacentWorstNode']=other[0][1] if other else None
                        row['reason']='Measured support skin; conservative idle plane footprint check. Continuous transitions and visual/instructor review pending.'
                        row['geometricObservationPass']=(abs(row['normalGapMm'])<=.3
                           and row['lateralMm'] <= (6 if p.get('color')=='white' else 3 if p.get('color')=='black' else 2)
                           and row['actuationErrorMm']<=.05 and row['actualSurfaceGapMm']<=.3
                           and row['penetrationMm']<=.3
                           and (row['idleGapMm'] is None or row['idleGapMm']>=1.5)
                           and (row['wholeSkinPlanePenetrationMm'] is None or row['wholeSkinPlanePenetrationMm']<=.3))
                except Exception as ex:row['reason']=str(ex)
                rows.append(row)
    return rows
def expected_pngs():
    names=[]
    for name in 'front_closed front_open back side_treble side_bass top hero_treble hero_bass detail_keyboard detail_bassboard detail_bellows detail_grille detail_strap_air'.split():
        names.append((f'png/renders/instrument/acc_{name}.png',(1600,1600),True))
    for e in EXERCISES:
        stem=e['clip'][3:]
        names.extend([(f'png/renders/steps/{s["png"]}',(1600,1200),True) for s in e['steps']])
        names.append((f'png/renders/player/{stem}_player.png',(1600,1200),True))
        names.append((f'png/reference/chart_{stem}.png',None,False))
    for name in 'ref_keyboard_map ref_bass_map ref_parts_map ref_finger_numbers ref_joint_map accordion-3d-설계-도면-1-정면 accordion-3d-설계-도면-2-확대'.split():
        names.append((f'png/reference/{name}.png',None,False))
    for group in ['Body','Keys','Bellows','Grille','Straps','HandSkin']:
        for kind in ['BaseColor','Normal','ORM']:names.append((f'png/textures/{group}_{kind}.png',(2048,2048),False))
    return names
def artifact(path,name,role,model=None):
    d={'path':name,'bytes':path.stat().st_size,'sha256':SHA(path),'role':role}
    if model:d['model']=model
    return d
def main():
    pa=argparse.ArgumentParser();pa.add_argument('--strict',action='store_true');pa.add_argument('--reuse-existing-measurements',action='store_true');args=pa.parse_args()
    ASSETS.joinpath('data').mkdir(parents=True,exist_ok=True)
    REVIEW.mkdir(exist_ok=True)
    checker_file=REVIEW/'gltf-validator.json'
    validator=json.loads(checker_file.read_text()) if checker_file.exists() else {}
    assets=[]; models={}; rows=[]; continuous=[]
    old_path=REVIEW/'asset-check.json'
    old=json.loads(old_path.read_text()) if args.reuse_existing_measurements and old_path.exists() else {}
    for n,rel in FILES.items():
        path=ASSETS/rel
        if not path.exists():models[n]={'status':'missing'};continue
        art=artifact(path,rel,'glb',n);assets.append(art)
        model={'status':'held','sha256':art['sha256'],'bytes':art['bytes']}
        models[n]=model
        try:
            m=GLB(path)
            model.update(triangles=m.triangles(),clipCount=len(m.anim),clips=list(m.anim),nodes=len(m.nodes))
            v=validator.get(rel)
            model['validatorErrors']=v['errors'] if v and v['sha256']==art['sha256'] else None
            model['validatorWarnings']=v['warnings'] if v and v['sha256']==art['sha256'] else None
            if n.startswith(('body','scene')):
                errors,stats=inspect_body(m,n.startswith('scene'))
                model['bodyErrors']=errors;model['measurements']=stats
                if n=='body_light' and model['triangles']>150000:errors.append('light triangle budget')
                if n=='body' and model['triangles']>300000:errors.append('body triangle budget')
                if n=='scene_light' and (model['triangles']>150000 or art['bytes']>15_000_000):errors.append('light model budget')
                if n=='scene' and art['bytes']>60_000_000:errors.append('standard model budget')
                model['bodyGeometry']='pass' if not errors else 'held'
                if n.startswith('scene'):
                    old_rows=[x for x in old.get('stepReports',[]) if x.get('modelSha256')==art['sha256']]
                    old_cont=[x for x in old.get('continuousActuationReports',[]) if x.get('modelSha256')==art['sha256']]
                    if len(old_rows)==204 and len(old_cont)==13 and all('actualSurfaceGapMm' in v for v in old_rows):
                        rows+=old_rows;continuous+=old_cont
                    else:
                        rows+=measure_poses(m,art['sha256']);continuous+=continuous_actuation(m,art['sha256'])
            else:
                hand='R' if n=='hand_right' else 'L'
                pads=[finger_id(m,hand,j) for j in range(1,6)]
                model['padMarkers']=len(pads)
            if n.startswith('body') and model.get('bodyGeometry')=='pass' and model['validatorErrors']==0:model['status']='pass'
        except Exception as e:model['error']=str(e)
    for name in ('accordion_layout.json','accordion_exercises.json'):
        # Runtime uses its bundled JSON. Include immutable input identities for cross-version protection.
        path=DATA/name
        assets.append(artifact(path,'data/'+name,'source-data'))
    pngs=expected_pngs();bad=[];present=0
    for rel,siz,alpha in pngs:
        p=PACK/rel
        if not p.exists():bad.append({'file':rel,'reason':'missing'});continue
        present+=1
        try:
            with Image.open(p) as im:
                im.load()
                if siz is not None and im.size!=siz:raise ValueError('wrong size '+str(im.size))
                if alpha and ('A' not in im.getbands() or im.getchannel('A').getextrema()[0]!=0 or im.getchannel('A').getextrema()[1]==0):
                    raise ValueError('no transparent background or blank image')
            assets.append(artifact(p,rel,'png'))
        except Exception as e:bad.append({'file':rel,'reason':str(e)})
    ve=[m.get('validatorErrors') for m in models.values()]
    gaps=[abs(x['normalGapMm']) for x in rows if x['normalGapMm'] is not None]
    actual_gaps=[x['actualSurfaceGapMm'] for x in rows if x.get('actualSurfaceGapMm') is not None]
    report={'models':models,'pngs':{'expected':len(pngs),'present':present,'invalidOrMissing':bad},'stepReports':rows,'continuousActuationReports':continuous,
            'notes':['Official validator output is SHA-bound.','Marker gap and local skin surface observations are measured separately.','Static plane/skin observations use conservative interior footprints. Continuous actuation tests sample 60Hz; skin collision between sampled contact poses, bevel/side and strap intersections, visual and instructor review remain pending.']}
    (REVIEW/'asset-check.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
    bodypreview=models.get('body_light',{}).get('status','held')=='pass'
    # A clip can become available for labeled geometry-only instruction only
    # when both integrated tiers have verified static and continuous results
    # bound to the current GLB SHA. Human performance or complete solid
    # collision certification is deliberately a separate, still-held status.
    skin_path=REVIEW/'hand-continuous.json'
    skin_report=json.loads(skin_path.read_text()) if skin_path.exists() else {}
    approved=[]
    for ex in EXERCISES:
        all_ok=(len(ve)==6 and all(v==0 for v in ve))
        for n in ('scene_light','scene'):
            model=models[n];sha=model.get('sha256')
            sr=[x for x in rows if x['modelSha256']==sha and x['clip']==ex['clip']]
            ac=[x for x in continuous if x['modelSha256']==sha and x['clip']==ex['clip']]
            cr=[r for skin_model in skin_report.get('models',[]) if skin_model.get('sha256')==sha for r in skin_model.get('results',[]) if r['clip']==ex['clip']]
            all_ok=all_ok and (
                model.get('bodyGeometry')=='pass' and len(sr)==3*len(ex['steps']) and all(x.get('geometricObservationPass') is True for x in sr)
                and len(ac)==1 and ac[0]['status']=='pass' and len(cr)==1
                and cr[0]['samples']>=ex['duration_s']*60+1
                and cr[0]['penetratingFrames']==0 and cr[0]['idleUnderClearanceFrames']==0)
        if all_ok:approved.append(ex['clip'])
    static_path=REVIEW/'hand-static-geometry.json'
    static_geom=json.loads(static_path.read_text()) if static_path.exists() else {}
    if static_geom.get('sha256') != models.get('scene_light',{}).get('sha256'):static_geom={}
    report['mechanicalPreviewClips']=approved
    report['mechanicalApprovedClips']=[]  # digit collision and ergonomic review prevent student release
    report['staticSolidGeometryReport']=static_geom if static_geom else None
    report['notes'].append('Digit-to-digit triangle crossings found in all 68 held poses of the light model. No observed static case crossings. Preview only; wrist/strap ergonomics, transition solid collisions and instructor review are held.')
    report['continuousSkinReport']=skin_report if skin_report else None
    (REVIEW/'asset-check.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
    manifest={
      'version':'1.0','assetRevision':'accordion-3d-r1','layoutVersion':LAYOUT['version'],'exerciseVersion':'1.0',
      'units':LAYOUT['units'],'axes':LAYOUT['axes'],'instrument':LAYOUT['dimensions_mm'],'files':FILES,
      'keys':LAYOUT['keys'],'buttons':LAYOUT['buttons'],'bellows':LAYOUT['bellows'],'clips':EXPECTED,'exercises':EXERCISES,
      'cameras':['Cam_Audience','Cam_Player','Cam_Keyboard','Cam_BassBoard','Cam_Bellows'],
      'measurements':{k:{s:v for s,v in m.items() if s not in ['clips','bodyErrors']} for k,m in models.items()},
      'verification':{'status':'held','bodyPreview':'pass' if bodypreview else 'held',
                      'validatorErrors':sum(ve) if len(ve)==6 and all(v is not None for v in ve) else None,
                      'maxContactErrorMm':max(actual_gaps) if actual_gaps else None,
                      'maxReferencePlaneErrorMm':max(gaps) if gaps else None,
                      'approvedClips':[],'previewClips':approved,'approvedCombinations':[],'previewOnly':True,
                      'selfCrossingStepCount':static_geom.get('selfCrossingStepCount'),'caseCrossingStepCount':static_geom.get('caseCrossingStepCount'),
                      'scope':'mechanical playable top-face previews; digit self-crossing detected; full collision and ergonomic review held; instructor and real-device review pending',
                      'instructorReview':'pending','teacherReview':'pending','fullCollisionReview':'held'},
      'artifacts':assets,'stepReports':rows,'continuousActuationReports':continuous
    }
    (ASSETS/'data/accordion_manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n')
    print(json.dumps({'models':{k:{q:v for q,v in m.items() if q in ['status','error','validatorErrors','bodyErrors','triangles','clipCount']} for k,m in models.items()},'pngs':{'present':present,'required':len(pngs),'bad':len(bad)},'contactObservations':len(rows),'staticGeometryPasses':sum(x.get('geometricObservationPass') is True for x in rows),'continuousActuationPasses':sum(x['status']=='pass' for x in continuous),'continuousActuationSamples':sum(x['samples'] for x in continuous),'bodyPreview':manifest['verification']['bodyPreview'],'mechanicalPreviewClips':len(approved),'approvedClips':0,'teachingReview':'held'},ensure_ascii=False,indent=2))
    if args.strict and (any(m.get('status')=='missing' or m.get('validatorErrors')!=0 or m.get('bodyGeometry')=='held' for m in models.values()) or bad or manifest['verification']['status']!='pass'):
        raise SystemExit(1)
if __name__=='__main__':main()
