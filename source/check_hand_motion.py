#!/usr/bin/env python3
"""60Hz conservative full-skin keyboard/button top-plane clearance test.

Reads exported GLB tracks and evaluates original skin vertices; tests both integration variants.
Thin bevels, skin self-collision, case/strap collision and surface triangles are outside this check.
The report is bound to model SHA-256. Static + moving target and idle checks are separately reported.
"""
from __future__ import annotations
import argparse,hashlib,json,math,time
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation,Slerp
from build_hands import ROOT,OUT,SOURCE,DIGITS,Hand,load_catalog,readglb,array,pose_matrix,ry
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def fast_skin(hand):
    by=[]
    for j in range(26):
        ids,ks=np.nonzero((hand.vertex_joints==j)&(hand.weights>1e-7))
        v=hand.Vloc[ids,ks]*hand.weights[ids,ks,None]
        by.append((ids,v))
    def f(W):
        res=np.zeros((len(hand.V),3))
        for i,(ids,v) in enumerate(by):
            res[ids]+=v@W[i,:3,:].T
        return res
    return f
def samples(d,b,a,times):
    tracks={}
    for ch in a['channels']:
        ni=ch['target']['node'];prop=ch['target']['path'];sm=a['samplers'][ch['sampler']]
        t=array(d,b,sm['input']).ravel();v=array(d,b,sm['output'])
        if prop=='rotation':
            # LINEAR quaternions use interpolation along the shortest arc.
            y=Slerp(t,Rotation.from_quat(v))(np.clip(times,t.min(),t.max())).as_matrix()
        elif prop=='translation':
            y=np.column_stack([np.interp(times,t,v[:,k])for k in range(3)])
        else:continue
        tracks[(ni,prop)]=y
    return tracks
def check_model(path,layout,cat,source):
    d,b=readglb(path); n={s['name']:i for i,s in enumerate(d['nodes']) if s.get('name')}; node=d['nodes']
    hands={s:Hand(*source,s)for s in 'RL'}; fast={s:fast_skin(h)for s,h in hands.items()}
    all_stats=[]
    keys=layout['keys']; buttons=layout['buttons']
    black=[k for k in keys if k['color']=='black']; neighbors={k['node']:[p for p in black if abs(k['y']-p['y'])<.015]if k['color']=='white' else []for k in keys}
    for ex in cat['exercises']:
        side='R' if ex['hand']=='right' else 'L'; h=hands[side]
        a=next(a for a in d['animations']if a['name']==ex['clip']);N=len(ex['steps']);duration=N+2
        # Exact boundaries and sampled frames included.
        ts=np.unique(np.r_[np.arange(duration*60+1)/60,[st['n']+x for st in ex['steps'] for x in (.15,.30,.5,.8,.95)]])
        tracks=samples(d,b,a,ts)
        hand_nodes=[n[name]for name in h.names]
        base=np.array([pose_matrix(node[i])for i in hand_nodes])
        local=np.repeat(base[None],len(ts),axis=0)
        for k,ni in enumerate(hand_nodes):
            if (ni,'rotation') in tracks:local[:,k,:3,:3]=tracks[(ni,'rotation')]
            if (ni,'translation') in tracks:local[:,k,:3,3]=tracks[(ni,'translation')]
        world=local.copy()
        for i,par in enumerate(h.parents):
            if par>=0:world[:,i]=world[:,par]@local[:,i]
        # Animated actuator track matrices are transformed back to their rest-local surface.
        active_nodes={st['node']for st in ex['steps']}
        finger_for_joint={j:f+1 for f,chain in enumerate(h.digits)for j in chain}
        dom=np.array([finger_for_joint.get(j,0)for j in h.vertex_joints[np.arange(len(h.V)),h.weights.argmax(axis=1)]])
        worst_pen=(-1e9,'',0.,0)
        worst_idle=(-1e9,'',0.,0)
        penframes=[];idleframes=[];holdPen=[];holdIdle=[]
        for k,t in enumerate(ts):
            V=fast[side](world[k]);
            if side=='L':V[:,0]+=.09
            low,high=V.min(0),V.max(0)
            ns=math.floor(t+1e-8); frac=t-ns
            active=ex['steps'][ns-1]if 1<=ns<=N else None
            contact=active is not None and .15-1.e-7<=frac<=.95+1.e-7
            active_f=active['finger']if active is not None else -1
            # During the entire step the planned active finger may approach; during shifting
            # both old and upcoming digit can move, but whole-skin penetration is always tested.
            moving_digits={active_f}
            if frac>.94999 and 1<=ns<N:moving_digits.add(ex['steps'][ns]['finger'])
            pmax=(-1e9,'',0)
            ivmax=(-1e9,'',0)
            candidates=keys if side=='R' else buttons
            for part in candidates:
                pname=part['node']; ni=n[pname]
                if side=='R':
                    x0=part['x_free']+.001;x1=part['x_grille']-.001
                    y=part['y']; width=(.0055 if part['color']=='black' else .0095)-.001
                    if low[0]>x1+.002 or high[0]<x0-.002 or low[1]>y+width or high[1]<y-width:continue
                    inds=np.flatnonzero((V[:,1]>=y-width)&(V[:,1]<=y+width)&(V[:,0]>=x0-.002)&(V[:,0]<=x1+.002))
                    P=V[inds]
                    if pname in active_nodes and (ni,'rotation')in tracks:
                        pivot=np.array(part['pivot']);R=tracks[(ni,'rotation')][k];P=(P-pivot)@R+pivot
                    sel=(P[:,0]>=x0)&(P[:,0]<=x1);top=part['top_z']
                    for key in neighbors[pname]:
                        sel &= ~((P[:,0]>=key['x_free'])&(abs(P[:,1]-key['y'])<=.0055))
                else:
                    x,y=part['x'],part['y'];w=.0027
                    if low[0]>x+w or high[0]<x-w or low[1]>y+w or high[1]<y-w:continue
                    inds=np.flatnonzero((abs(V[:,0]-x)<w)&(abs(V[:,1]-y)<w))
                    P=V[inds];sel=np.linalg.norm(P[:,:2]-np.array([x,y]),axis=1)<w
                    top=part['top_z']
                    if pname in active_nodes and (ni,'translation')in tracks:
                        top+=tracks[(ni,'translation')][k,2]-node[ni]['translation'][2]
                if np.any(sel):
                    dmm=(top-P[sel,2])*1000;ii=inds[sel]; im=int(np.argmax(dmm))
                    pmax=max(pmax,(float(dmm[im]),pname,int(dom[ii[im]])))
                    idle=(dom[ii]>0)&~np.isin(dom[ii],list(moving_digits))
                    if np.any(idle):
                        ii2=ii[idle];dt=dmm[idle];j=int(np.argmax(dt));ivmax=max(ivmax,(float(dt[j]),pname,int(dom[ii2[j]])))
            if pmax[0]>worst_pen[0]:worst_pen=(pmax[0],pmax[1],float(t),pmax[2])
            if ivmax[0]>worst_idle[0]:worst_idle=(ivmax[0],ivmax[1],float(t),ivmax[2])
            hold=active is not None and .30-1e-7<=frac<=.80+1e-7
            if pmax[0]>.3000001:
                penframes.append([round(float(t),5),pmax[1],round(pmax[0],4),pmax[2]])
                if hold:holdPen.append(penframes[-1])
            if ivmax[0]>-1.499999:
                idleframes.append([round(float(t),5),ivmax[1],round(ivmax[0],4),ivmax[2]])
                if hold:holdIdle.append(idleframes[-1])
        def fix(v):
            return [None if x==-1e9 else x for x in v]
        st={'clip':ex['clip'],'samples':len(ts),'worstPenetrationMm':fix(worst_pen),'maxIdlePenetrationMm':fix(worst_idle),
            'penetratingFrames':len(penframes),'holdPenetratingFrames':len(holdPen),'idleUnderClearanceFrames':len(idleframes),'holdIdleUnderClearanceFrames':len(holdIdle),
            'worstPenetrationExamples':sorted(penframes,key=lambda a:-a[2])[:8],'worstIdleExamples':sorted(idleframes,key=lambda a:-a[2])[:8]}
        all_stats.append(st)
        print(path.name,ex['clip'],st['penetratingFrames'],st['idleUnderClearanceFrames'],st['worstPenetrationMm'],st['maxIdlePenetrationMm'],flush=True)
    return {'model':path.name,'sha256':sha(path),'results':all_stats,'pass':all(not r['penetratingFrames'] and not r['idleUnderClearanceFrames']for r in all_stats)}
def run():
    pa=argparse.ArgumentParser();pa.add_argument('--light-only',action='store_true');args=pa.parse_args()
    l,c=load_catalog();src=readglb(SOURCE)
    models=['accordion_hands_light.glb'] if args.light_only else ['accordion_hands_light.glb','accordion_hands.glb']
    report={'method':'Post-export GLB quaternion/translation evaluation, deformed full skin mesh vertices, conservative playable surface top footprints (1mm inset keyboard; 2.7mm radial bass, bevels excluded). Closed-coordinate sampling at 60Hz + exact step timing boundaries, rigid Bass parenting preserves hand/panel relative transforms when opening. No side, triangle-triangle, strap/case or self-collision validation.',
            'limits':{'maxPenetrationMm':.3,'minIdleClearanceMm':1.5},'models':[]}
    for m in models:
        report['models'].append(check_model(OUT/m,l,c,src))
        (ROOT/'review/hand-continuous.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__': run()
