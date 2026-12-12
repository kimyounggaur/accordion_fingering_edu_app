#!/usr/bin/env python3
"""Additional static mesh checks for finger-to-finger and case/strap intersections.
Conservative static 68-frame test. Test all separated-hand digit triangles and rigid case triangles.
Moller–Trumbore crossing tests do not prove absence of coplanar overlaps or provide penetration depth.
"""
import json,hashlib,numpy as np
from scipy.spatial import cKDTree
from build_hands import *
from check_hand_motion import samples,fast_skin
def triangles_cross(A,B):
    ar=A.reshape(-1,3,3);br=B.reshape(-1,3,3)
    if len(A)==0:return np.zeros(0,dtype=bool)
    ret=np.zeros(len(ar),bool)
    for t,e in ((ar,br),(br,ar)):
        e1=t[:,1]-t[:,0];e2=t[:,2]-t[:,0]
        for i in range(3):
            orig=e[:,i];direc=e[:,((i+1)%3)]-orig
            p=np.cross(direc,e2);det=(e1*p).sum(1);valid=np.abs(det)>1e-12
            inv=np.divide(1.,det,out=np.zeros_like(det),where=valid)
            tv=orig-t[:,0];u=(tv*p).sum(1)*inv
            q=np.cross(tv,e1);v=(direc*q).sum(1)*inv;f=(e2*q).sum(1)*inv
            ret|=valid&(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(f>=-1e-7)&(f<=1+1e-7)
    return ret
def intersections(A,B):
    if not len(A) or not len(B):return 0
    alo,ahi=A.min(1),A.max(1);blo,bhi=B.min(1),B.max(1)
    # Localize both triangle sets before broadphase, preventing the long case triangles
    # from creating excessively large sphere queries.
    sa=np.all(alo<=bhi.max(0),axis=1)&np.all(ahi>=blo.min(0),axis=1)
    sb=np.all(blo<=ahi.max(0),axis=1)&np.all(bhi>=alo.min(0),axis=1)
    A,alo,ahi=A[sa],alo[sa],ahi[sa];B,blo,bhi=B[sb],blo[sb],bhi[sb]
    if not len(A) or not len(B):return 0
    # Direct AABB comparisons chunked by B keep peak memory bounded.
    count=0
    for i in range(0,len(B),128):
        bl,bh=blo[i:i+128],bhi[i:i+128]
        ka,kb=np.nonzero((alo[:,None,:]<=bh[None]).all(2)&(ahi[:,None,:]>=bl[None]).all(2))
        if len(ka):count+=int(triangles_cross(A[ka],B[i+kb]).sum())
    return count
def static_report(path):
    sj,sb=readglb(SOURCE);d,b=readglb(path);layout,cat=load_catalog();n=nmap(d)
    h={s:Hand(sj,sb,s)for s in 'RL'};ss={s:fast_skin(h[s])for s in h}
    faces={};digits={}
    for side in 'RL':
        hand=h[side];pf=sj['meshes'][hand.skin_idx]['primitives'][0]
        fs=array(sj,sb,pf['indices']).reshape(-1,3);faces[side]=fs
        # Isolated digits exclude their metacarpals and the joint shares/webbing rooted in the palm.
        dom=hand.vertex_joints[np.arange(len(hand.V)),hand.weights.argmax(1)]
        digits[side]=[]
        for chain in hand.digits:
            eligible=np.isin(dom,chain[1:])&(hand.weights.max(1)>.75)
            digits[side].append(fs[eligible[fs].all(1)])
    body={}
    for side,names in [('R',['TrebleCase','KeyBed','Grille','Reg_T1','Reg_T2','Reg_T3','Reg_T4','Reg_T5','Reg_T6','Reg_T7','BellowsStraps','ShoulderStraps','TrebleFrame']),
                       ('L',['BassCase','ButtonBoard','BassStrap','Reg_B1','Reg_B2','Reg_B3','AirButton','BassFrame'])]:
        body[side]={}
        for name in names:
            if name not in n:continue
            obj=d['nodes'][n[name]];m=d['meshes'][obj['mesh']];T=pose_matrix(obj);tri=[]
            for p in m['primitives']:
                pts=array(d,b,p['attributes']['POSITION']);P=pts@T[:3,:3].T+T[:3,3]
                ind=array(d,b,p['indices']).reshape(-1,3) if 'indices'in p else np.arange(len(P)).reshape(-1,3)
                tri.append(P[ind])
            body[side][name]=np.concatenate(tri)
    rows=[]
    for ex in cat['exercises']:
        side='R' if ex['hand']=='right' else 'L';hand=h[side]
        ani=next(a for a in d['animations']if a['name']==ex['clip']);ts=np.array([s['n']+.5 for s in ex['steps']])
        tracks=samples(d,b,ani,ts);hni=[n[name]for name in hand.names]
        base=np.array([pose_matrix(d['nodes'][i])for i in hni])
        local=np.repeat(base[None],len(ts),axis=0)
        for k,ni in enumerate(hni):
            if (ni,'rotation')in tracks:local[:,k,:3,:3]=tracks[(ni,'rotation')]
            if (ni,'translation')in tracks:local[:,k,:3,3]=tracks[(ni,'translation')]
        world=local.copy()
        for j,par in enumerate(hand.parents):
            if par>=0:world[:,j]=world[:,par]@world[:,j]
        for i,st in enumerate(ex['steps']):
            skin=ss[side](world[i])
            t=skin[faces[side]]
            selfhits={}
            for a in range(5):
                for bb in range(a+1,5):
                    count=intersections(skin[digits[side][a]],skin[digits[side][bb]])
                    if count:selfhits[f'{a+1}-{bb+1}']=count
            casehits={}
            for name,tris in body[side].items():
                count=intersections(t,tris)
                if count:casehits[name]=count
            rows.append({'clip':ex['clip'],'n':st['n'],'finger':st['finger'],'selfCrossingTrianglePairs':selfhits,'caseCrossingTrianglePairs':casehits})
        print(ex['clip'],[x for x in rows[-len(ex['steps']):]if x['selfCrossingTrianglePairs']or x['caseCrossingTrianglePairs']],flush=True)
    return {'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'file':path.name,'testedSteps':len(rows),
            'selfCrossingStepCount':sum(bool(r['selfCrossingTrianglePairs'])for r in rows),'caseCrossingStepCount':sum(bool(r['caseCrossingTrianglePairs'])for r in rows),'steps':rows}
def run():
    path=OUT/'accordion_hands_light.glb';d=static_report(path)
    (ROOT/'review/hand-static-geometry.json').write_text(json.dumps({'method':'Separated digit triangle-pair non-coplanar crossing tests and skin versus static case/strap triangle surfaces at n+0.5 s. Dominant digit weight > .75; exclude palm and mixed web triangles. Left parent local coordinates represent closed and open Bass parenting. This does not evaluate coplanar touching, inter-frame crossings, penetration depth, ergonomic strap alignment.',**d},indent=2))
if __name__=='__main__':run()
