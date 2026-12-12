"""Read the exported body GLBs back independently and measure their geometry.

This checks mechanical dimensions, skinning, animation, and hierarchy. The
Khronos format checks and the 408 hand contacts are separate test suites.
"""
import hashlib,json,struct
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

ROOT=Path(__file__).resolve().parents[1]
LAYOUT=json.loads((ROOT/'data/accordion_layout.json').read_text())
FOLDER=ROOT/'public/assets/accordion-3d-r1/glb'


def near(a,b,tol=.1):
    if np.max(np.abs(np.array(a)-b))>tol: raise ValueError(f'{a} outside {b} ± {tol}')


def bounds(a): return [round(float(np.min(a)),5),round(float(np.max(a)),5)]


def closest_distance(point,triangles):
    """Minimum point-to-triangle distance including edges. Only perpendicular
    projections with nonnegative barycentric coordinates lie on a face."""
    a,b,c=triangles.transpose(1,0,2)
    u,v=b-a,c-a
    n=np.cross(u,v)
    def dot(x,y):return np.sum(x*y,axis=1)
    n2=dot(n,n)
    valid=n2>1e-20
    n2=np.where(valid,n2,1.)
    bary_b=dot(np.cross(point-a,v),n)/n2
    bary_c=dot(np.cross(u,point-a),n)/n2
    mask=valid & (bary_b>=-1e-9) & (bary_c>=-1e-9) & (bary_b+bary_c<=1+1e-9)
    dist=np.where(mask,np.abs(dot(n,point-a))/np.sqrt(n2),np.inf)
    for start,end in ((a,b),(b,c),(c,a)):
        edge=end-start
        f=np.clip(dot(point-start,edge)/np.maximum(dot(edge,edge),1e-20),0,1)
        proj=start+edge*f[:,None]
        dist=np.minimum(dist,np.linalg.norm(point-proj,axis=1))
    return float(dist.min())


def measure(path):
    raw=path.read_bytes()
    sig,ver,nbytes,dsize,tag=struct.unpack_from('<4sIII4s',raw)
    assert (sig,ver,nbytes,tag)==(b'glTF',2,len(raw),b'JSON')
    gltf=json.loads(raw[20:20+dsize])
    nodes=gltf['nodes']
    names={n['name']:i for i,n in enumerate(nodes)}
    assert len(nodes)==len(names)
    parents={nodes[c]['name']:node['name'] for node in nodes for c in node.get('children',[])}
    def attr(i):
        a=gltf['accessors'][i]
        v=gltf['bufferViews'][a['bufferView']]
        assert 'byteStride' not in v
        w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        fmt={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]
        start=28+dsize+v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(raw,dtype=fmt,offset=start,count=w*a['count']).reshape(-1,w)
    def primitives(name):
        return gltf['meshes'][nodes[names[name]]['mesh']]['primitives']
    def local(name):
        return np.vstack([attr(prim['attributes']['POSITION']) for prim in primitives(name)]).astype(float)*1000
    assert len(gltf['animations'])==1
    clip=gltf['animations'][0]
    assert clip['name']=='Bellows_Open'
    channels=clip['channels']
    assert len(channels)==34
    assert {(c['target']['node'],c['target']['path']) for c in channels}=={
        (names[f'Bellows_{i:02d}'],p) for i in range(1,18) for p in ('rotation','translation')}
    def world(t):
        props=[dict(node) for node in nodes]
        for c in channels:
            s=clip['samplers'][c['sampler']]
            assert s['interpolation']=='LINEAR'
            a=attr(s['input']).ravel()
            assert a.tolist()==[0,1]
            values=attr(s['output']).astype(float)
            i,p=c['target']['node'],c['target']['path']
            props[i][p]=Slerp(a,Rotation.from_quat(values))(t).as_quat() if p=='rotation' else ((1-t)*values[0]+t*values[1])
        out={}
        def visit(i,parent):
            obj=props[i]
            mat=np.eye(4)
            mat[:3,3]=obj.get('translation',[0,0,0])
            mat[:3,:3]=Rotation.from_quat(obj.get('rotation',[0,0,0,1])).as_matrix()
            assert obj.get('scale',[1,1,1])==[1,1,1]
            out[obj['name']]=parent@mat
            for child in obj.get('children',[]): visit(child,out[obj['name']])
        visit(names['Accordion'],np.eye(4))
        return out

    rest=world(0)
    def world_mm(name):
        mat=rest[name]
        return local(name)@mat[:3,:3].T + mat[:3,3]*1000
    near(rest['Accordion'],np.eye(4),1e-8)
    near(rest['Bass'][:3,3],[.09,0,0],1e-7)
    assert parents['Bass']=='Bellows_17' and parents['BellowsSkin']=='Accordion'
    assert all(parents[f'Bellows_{i:02}']==f'Bellows_{i-1:02}' for i in range(1,18))
    for name,parent in [('Cam_Keyboard','Treble'),('Cam_Player','Treble'),('Cam_Audience','Treble'),
                        ('Cam_Bellows','Treble'),('Cam_BassBoard','Bass')]:
        assert parents[name]==parent and 'camera' in nodes[names[name]]
    for bank,count,parent in [('T',7,'Treble'),('B',3,'Bass')]:
        for i in range(1,count+1):
            name=f'Reg_{bank}{i}'
            assert parents[name]==parent and nodes[names[name]]['extras']['travel']==.003
    assert parents['AirButton']=='Bass' and nodes[names['AirButton']]['extras']['travel']==.004
    for n in ['BassStrap','BellowsStraps','ShoulderStraps','TrebleFrame','BassFrame','Grille','ButtonBoard']:
        assert n in names
    mechanical={}
    # Compare each nominal pad target to the actual surface rather than a
    # distant corner of a long planar key. A rigid press preserves distance.
    target_errors={}
    for item in LAYOUT['buttons']+LAYOUT['keys']:
        name=item['node']
        mat=rest[name]
        p=(np.array(item['contact'])-mat[:3,3])@mat[:3,:3]*1000
        tris=np.vstack([attr(prim['attributes']['POSITION'])[attr(prim['indices']).reshape(-1,3)] for prim in primitives(name)])
        target_errors[name]=closest_distance(p,tris.astype(float)*1000)
    worst=max(target_errors,key=target_errors.get)
    near(target_errors[worst],0,.3)
    mechanical['padTargetToSurface']={'count':len(target_errors),'maxMm':round(target_errors[worst],5),'node':worst}
    for name,expected in [('BassCase',[105,486,194]),('TrebleCase',[120,486,194]),
                          ('TrebleFrame',[15,486,194]),('BassFrame',[15,486,194])]:
        a=np.ptp(world_mm(name),axis=0)
        near(a,expected)
        mechanical[name+'Mm']=a.round(5).tolist()
    width=max(world_mm('BassCase')[:,0])-min(world_mm('Key_F3')[:,0])
    near(width,425)
    mechanical['freeEdgeToBassCaseMm']=round(float(width),5)
    tips={'white':[],'black':[]}
    contacts={'white':[],'black':[]}
    for k in LAYOUT['keys']:
        name=k['node']
        assert parents[name]=='Treble' and nodes[names[name]]['extras']==k
        pivot=rest[name][:3,3]*1000
        near(pivot,np.array(k['pivot'])*1000)
        geom=world_mm(name)
        near(geom[:,2].max(),k['top_z']*1000)
        near(geom[:,0].min(),k['x_free']*1000)
        near(geom[:,0].max(),k['x_grille']*1000)
        color=k['color']
        near(np.ptp(geom[:,1]),19 if color=='white' else 11)
        candidates=geom[geom[:,0]<=geom[:,0].min()+.0001]
        tip=candidates[np.argmax(candidates[:,2])]
        rotation=Rotation.from_rotvec(np.array(k['press_axis'])*k['press_angle_rad'])
        def dip(p):
            return float((p-pivot-rotation.apply(p-pivot))[2])
        d=dip(tip)
        near(d,5 if color=='white' else 3.46,.05)
        tips[color].append(d)
        cd=dip(np.array(k['contact'])*1000)
        near(cd,3.97 if color=='white' else 2.94,.01)
        contacts[color].append(cd)
    mechanical['tipDipMm']={k:bounds(v) for k,v in tips.items()}
    mechanical['contactDipMm']={k:bounds(v) for k,v in contacts.items()}
    travel=[]
    for b in LAYOUT['buttons']:
        name=b['node']
        assert parents[name]=='Bass' and nodes[names[name]]['extras']==b
        points=world_mm(name)
        near(np.ptp(points,axis=0)[:2],[7.2,7.2])
        center=(points.max(axis=0)+points.min(axis=0))*.5
        near(center[:2],np.array(b['contact'])[:2]*1000)
        near(points[:,2].max(),99)
        pressed=points+np.array(b['press_dir'])*1000*b['travel']
        delta=float(points[:,2].max()-pressed[:,2].max())
        near(delta,4.5,.05)
        travel.append(delta)
    mechanical['buttonTravelMm']=bounds(travel)
    mechanical['dimpleCenterBelowRimMm']=round(float(local('Btn_FB_c00')[:,2].max()-local('Btn_FB_c00')[-1,2]),4)
    skin=gltf['skins'][nodes[names['BellowsSkin']]['skin']]
    assert skin['joints']==[names[n] for n in LAYOUT['bellows']['joints']]
    inv=attr(skin['inverseBindMatrices']).reshape((-1,4,4)).transpose(0,2,1)
    samples=[]
    for sample in LAYOUT['bellows']['samples']:
        t=sample['t']
        mats=world(t)
        start=mats['Bellows_00']
        end=mats['Bellows_17']
        down=np.linalg.norm(end[:3,3]-start[:3,3])*1000
        top=np.linalg.norm((end-start)@np.array([0,.486,0,1]))*1000
        near(down,sample['bottom_open_mm'],1)
        near(top,sample['top_open_mm'],1)
        near((end-start)[:2,3]*1000,np.array(sample['last_joint_pivot'])*1000,.05)
        joint_mats=np.stack([mats[nodes[i]['name']] for i in skin['joints']])@inv
        min_area=float('inf')
        for prim in primitives('BellowsSkin'):
            a=prim['attributes']
            q=attr(a['POSITION'])
            mesh=np.c_[q,np.ones(len(q))]
            joint=attr(a['JOINTS_0'])
            weight=attr(a['WEIGHTS_0'])
            near(weight.sum(axis=1),1,1e-6)
            skin_mats=np.einsum('ijkm,ij->ikm',joint_mats[joint],weight)
            points=np.einsum('ijk,ik->ij',skin_mats,mesh)[:,:3]
            if t==0: near(points,q,1e-6)
            tris=points[attr(prim['indices']).reshape(-1,3)]*1000
            area=np.linalg.norm(np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]),axis=1)*.5
            min_area=min(min_area,float(np.min(area)))
        assert min_area>.0001
        samples.append({'t':t,'topMm':round(float(top),5),'bottomMm':round(float(down),5),
                        'joint17Mm':(end[:3,3]*1000).round(5).tolist(),
                        'minTriangleAreaMm2':round(min_area,5)})
    triangles=sum(len(attr(p['indices']))//3 for n in nodes if 'mesh' in n for p in primitives(n['name']))
    assert triangles<= (150000 if 'light' in path.name else 300000)
    return {'filename':path.name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
            'nodes':len(nodes),'drawnTriangles':triangles,'keys':len(tips['white'])+len(tips['black']),
            'buttons':len(travel),'cameraNodes':len(gltf['cameras']),'bellowsJoints':len(skin['joints']),
            'animationChannels':len(channels),'mechanics':mechanical,'bellowsSamples':samples}


if __name__=='__main__':
    result={'layoutVersion':LAYOUT['version'],'models':[measure(FOLDER/n) for n in ['accordion_light.glb','accordion.glb']],
            'scope':'Body geometry and skin samples. Separate format validator and hand-contact reports required.',
            'limitations':['Width excludes straps and fittings. The original 431 mm value remains unverified.',
                           'BellowsSkin has an identity ancestor. Keep Accordion at identity.',
                           'Positive triangle areas do not establish absence of arbitrary interpenetration.']}
    report=ROOT/'review/instrument.json'
    report.parent.mkdir(parents=True,exist_ok=True)
    report.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    for row in result['models']:print(row['filename'],row['drawnTriangles'],row['mechanics'])
