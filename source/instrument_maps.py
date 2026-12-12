"""Generate the three instrument reference maps from the canonical layout.
Requires Noto Sans CJK KR or a compatible font selected via NOTO_CJK_HOME.
"""
import json,os
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageFont, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
LAYOUT=json.loads((ROOT/'data/accordion_layout.json').read_text())
OUT=ROOT/'asset-pack/png/reference'
OUT.mkdir(parents=True,exist_ok=True)
FONTS=Path(os.getenv('NOTO_CJK_HOME','/usr/share/fonts/opentype/noto'))
NAVY='#18324B'
SLATE='#506A7F'
CORAL='#BC4521'
PAPER='#FBFAF5'
EDGE='#C9D3DA'
WHITE='#FFFFFF'
DARK='#1D2D39'
COLORS=['#CFD6EB','#ABDAD9','#F8D8B7','#EDC5CD','#D9CBE5','#D9E3E9']
RANGE_COLORS=['#B94926','#397570','#5367A0','#755886']


@lru_cache(None)
def font(size,bold):
    style='Bold' if bold else 'Regular'
    return ImageFont.truetype(str(FONTS/f'NotoSansCJK-{style}.ttc'),size,index=1)


def text(x,y,s,size=30,color=NAVY,b=False,anchor='lm'):
    draw.text((x,y),str(s),fill=color,font=font(size,b),anchor=anchor)


def center(x,y,s,size=30,color=NAVY,b=False):
    text(x,y,s,size,color,b,'mm')


def box(bounds,fill,stroke=None,r=12,w=2):
    draw.rounded_rectangle(bounds,r,fill,outline=stroke,width=w)


def circle(x,y,r,fill,stroke=None,w=2):
    draw.ellipse((x-r,y-r,x+r,y+r),fill=fill,outline=stroke,width=w)


def line(points,color=EDGE,w=2):
    draw.line(points,color,width=w,joint='curve')


def card(number,title,subtitle):
    global image,draw
    image=Image.new('RGB',(2048,2560),PAPER)
    draw=ImageDraw.Draw(image)
    draw.rectangle((0,0,2048,216),fill=NAVY)
    text(76,83,title,68,WHITE,True)
    text(76,164,subtitle,31,'#D3E1EB')
    text(1972,76,'REFERENCE   /   0'+str(number),27,'#C1D2E1',True,'rm')


def finish(file,foot):
    line([(72,2448),(1976,2448)],EDGE,3)
    text(76,2494,foot,27,SLATE)
    image.save(OUT/('ref_'+file+'_map.png'))


def pitch(s):
    return s.replace('dim','°').replace('#','♯').replace('b','♭')


def keyboard():
    card(1,'오른손 건반 지도','정면에서 본 41건반  ·  턱 쪽에서 무릎 쪽으로 갈수록 음이 높아집니다.')
    keys=LAYOUT['keys']
    x0,x1=80,1042
    def ypos(k):return 1352-k['y']*4180
    center(292,287,'흰건반  24',31,SLATE,True)
    center(777,287,'검은건반  17',31,SLATE,True)
    center(1174,287,'MIDI',30,SLATE,True)
    center(1630,287,'건반 수에 따른 음역',31,SLATE,True)
    box((x0-9,339,x1+9,2366),NAVY,None,17)
    for k in keys:
        y=ypos(k)
        if k['color']=='white':
            cardcolor='#FCE8D9' if k['midi']==60 else WHITE
            box((x0,y-40,x1,y+40),cardcolor,EDGE,7)
            text(x0+45,y,k['note'],36,CORAL if k['midi']==60 else NAVY,True)
            text(x0+183,y,k['solfege'],33,NAVY,True)
            if k['midi']==60:text(x0+273,y,'가온 도',26,CORAL,True)
    for k in keys:
        y=ypos(k)
        if k['color']=='black':
            box((512,y-23,x1+1,y+23),DARK,None,5)
            text(548,y,pitch(k['note'])+'   /   '+pitch(k['note_flat']),26,WHITE,True)
            text(827,y,k['solfege'],25,'#DAE6EB')
        line([(1051,y),(1116,y)],EDGE)
        center(1174,y,k['midi'],24,CORAL if k['midi']==60 else SLATE,True)
    for i,size in enumerate([26,34,37,41]):
        group=[k for k in keys if size in k['sizes']]
        a,b=group[0],group[-1]
        x=1373+165*i
        y1,y2=ypos(a),ypos(b)
        col=RANGE_COLORS[i]
        box((x-52,y1-20,x+52,y2+20),col,None,22)
        center(x,y1+25,a['note'],29,WHITE,True)
        center(x,y2-25,b['note'],29,WHITE,True)
        center(x,(y1+y2)/2,size,40,WHITE,True)
        center(x,(y1+y2)/2+55,'건반',23,WHITE,True)
        for yy in (y1,y2):line([(x-72,yy),(x-53,yy)],col,4)
    finish('keyboard','MIDI 60은 가온 도(C4)입니다. 검은건반의 올림표와 내림표는 같은 위치를 가리킵니다.')


def bass():
    card(2,'왼손 베이스 지도','정면에서 본 6줄 120버튼  ·  대각선으로 연결된 버튼이 같은 칸입니다.')
    names=['카운터베이스','기본베이스','장화음','단화음','7화음','감7화음']
    codes=['CB','FB','MAJ','MIN','SEV','DIM']
    buttons=LAYOUT['buttons']
    def xy(p):
        return (311+p['row_index']*222,1365-(p['y']/.015)*85)
    text(70,313,'칸',30,SLATE,True)
    for i,name in enumerate(names):
        x=311+i*222
        box((x-106,261,x+106,374),COLORS[i])
        center(x,293,codes[i],30,NAVY,True)
        center(x,341,name,26,NAVY)
    for i,size in enumerate([48,72,96,120]):
        x=1596+i*107
        col=RANGE_COLORS[i]
        center(x,310,size,31,col,True)
        group=[p for p in buttons if size in p['sizes'] and p['row']=='DIM']
        y1=min(xy(p)[1] for p in group)
        y2=max(xy(p)[1] for p in group)
        box((x-37,y1-17,x+37,y2+17),col,None,19)
        for p in group:
            center(x,xy(p)[1],pitch(p['column_root']),22,WHITE,True)
    for c in range(-9,11):
        pts=sorted([p for p in buttons if p['col']==c],key=lambda p:p['row_index'])
        color=CORAL if c==0 else '#BCCBD3'
        line([xy(pts[0]),xy(pts[-1])],color,6 if c==0 else 3)
        xx,yy=xy(pts[0])
        text(62,yy,pts[0]['node'].split('_')[-1],28,CORAL if c==0 else SLATE,True)
        line([(139,yy),(228,yy)],color,3)
        for p in pts:
            x,y=xy(p)
            mark=p['mark'] is not None
            box((x-70,y-34,x+70,y+34),COLORS[p['row_index']],CORAL if mark else WHITE,31,5 if mark else 2)
            center(x,y,pitch(p['sound']),28,NAVY,True)
            if mark:circle(x+52,y,6,CORAL)
    finish('bass','점은 촉각 표시가 있는 기본베이스 C·A♭·E입니다. 오른쪽 띠에서 48·72·96·120베이스의 칸 범위를 확인하세요.')


def parts():
    card(3,'아코디언 부품 지도','연주자를 마주 본 정면  ·  닫힌 상태의 배치 좌표를 기준으로 그린 학습용 도식입니다.')
    scale=3.26
    def p(x,y):return (1039+(x+17.5)*scale,1218-y*scale)
    def rect(x1,y1,x2,y2,fill,r=7):
        box((*p(x1,y1),*p(x2,y2)),fill,None,r)
    for i in range(17):
        x=15+60*i/17
        rect(x,242,x+60/17,-242,'#8D2630',0)
        line([p(x,242),p(x,-242)],DARK,5)
    for x in [0,75]: rect(x,243,x+15,-243,'#495464',7)
    for a,b in [(-120,0),(90,195)]:rect(a,243,b,-243,DARK,40)
    rect(-230,242,-118,-242,NAVY)
    for color in ('white','black'):
        for k in LAYOUT['keys']:
            if k['color']!=color:continue
            y=k['y']*1000
            h=9.42 if color=='white' else 5.5
            rect(k['x_free']*1000,y+h,-120,y-h,WHITE if color=='white' else DARK,3)
    rect(-80,205,-15,-205,'#536876',22)
    for i in range(-8,9):
        y=22*i
        line([p(-80,y+4),p(-47,y-5),p(-15,y+4)],'#D1D6D2',8)
    line([p(-47,199),p(-47,-199)],'#D1B077',8)
    for i in range(-3,4):
        rect(-112,39*i+18,-93,39*i-18,'#E9D9BD')
        circle(*p(-102,39*i),13,None,NAVY,3)
    for i in range(-1,2):rect(93,47*i+20,111,47*i-20,'#E9D9BD')
    rect(113,71,121,52,'#E7D6BA')
    for b in LAYOUT['buttons']:
        circle(*p(b['x']*1000,b['y']*1000),11,WHITE)
        if b['mark']:circle(*p(b['x']*1000,b['y']*1000),5,CORAL)
    line([p(x,y) for x,y in [(191,205),(216,172),(231,0),(216,-172),(191,-205)]],DARK,18)
    labels=[('흰건반',-209,110),('검은건반',-163,61),('오른손 레지스터',-102,-78),
            ('그릴',-47,150),('벨로즈',45,82),('접합 틀',7,-174),
            ('왼손 레지스터',102,-47),('공기 버튼',117,62),('베이스 버튼판',160,-96),
            ('왼손 끈',231,-12)]
    for i,(name,x,y) in enumerate(labels):
        xx,yy=p(x,y)
        circle(xx,yy,31,CORAL,WHITE,3)
        center(xx,yy,i+1,28,WHITE,True)
        xx=122+(i%5)*388;yy=2169+(i//5)*106
        circle(xx,yy,31,CORAL)
        center(xx,yy,i+1,28,WHITE,True)
        text(xx+53,yy,name,31,NAVY,True)
    center(p(-169,0)[0],330,'오른손',35,NAVY,True)
    center(p(146,0)[0],330,'왼손',35,NAVY,True)
    finish('parts','레지스터는 음색을 바꾸고, 공기 버튼은 소리 없이 벨로즈를 여닫을 때 사용합니다.')


if __name__=='__main__':
    keyboard()
    bass()
    parts()
