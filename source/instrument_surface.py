"""Procedural seamless PBR textures. All maps are original and tile in both directions.
The grille's diamond perforations are cut by the alpha channel.
"""
from pathlib import Path
import numpy as np
from PIL import Image

FOLDER=Path(__file__).resolve().parents[1]/'asset-pack/png/textures'
MATERIALS={
    # SRGB tint, roughness (G), metalness (B)
    'Body': ((26,33,42),69,36),
    'Keys': ((255,250,236),79,8),
    'Bellows': ((145,19,34),185,0),
    'Grille': ((173,174,173),89,205),
    'Straps': ((37,31,30),156,2)
}


def maps(name):
    tint,rough,metal=MATERIALS[name]
    # 128 px tile repeated 16 times keeps the raw data small enough for handhelds.
    size=128
    y,x=np.mgrid[:size,:size]*(np.pi*2/size)
    alpha=None
    if name=='Grille':
        v=np.abs(np.cos(x/2)*np.cos(y/2))
        alpha=np.where(v>.45,0,255)
        relief=np.clip((.45-v)*12,0,1)*.27
        grain=3*np.cos(23*y)+7*relief
    elif name=='Bellows':
        relief=np.sin(8*x)*np.cos(8*y)*.052+np.sin(16*x+3*y)*.032
        grain=63*relief
    elif name=='Straps':
        relief=.09*(np.sin(6*x+np.cos(y*8))*np.cos(7*y)+np.cos(11*x-3*y)*.5)
        grain=25*relief
    elif name=='Keys':
        relief=.01*np.cos(4*x+3*y)
        grain=.8*np.cos(x)*np.cos(y)
    else:
        relief=.012*np.cos(3*x+y)*np.sin(x-2*y)
        grain=0*x
    gx,gy=[.5*(np.roll(relief,-1,i)-np.roll(relief,1,i)) for i in (1,0)]
    n=np.stack([-gx,gy,1+0*x],axis=2)
    n=n/np.linalg.norm(n,axis=2,keepdims=True)
    base=np.stack([grain+i for i in tint]+([] if alpha is None else [alpha]),axis=2)
    orm=np.stack([255+0*x,rough+grain,metal+0*x],axis=2)
    return {'BaseColor':base,'Normal':(n+1)*127.5,'ORM':orm}


def generate():
    FOLDER.mkdir(parents=True,exist_ok=True)
    for name in MATERIALS:
        for suffix,arr in maps(name).items():
            tile=np.clip(np.rint(arr),0,255).astype('uint8')
            image=Image.fromarray(np.tile(tile,(16,16,1)))
            image.save(FOLDER/(name+'_'+suffix+'.png'),compress_level=6)


if __name__=='__main__':
    generate()
