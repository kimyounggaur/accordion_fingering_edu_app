"""Original charts generated solely from the two canonical JSON inputs.
No external teaching images, scores or text excerpts are copied.
"""
from pathlib import Path
import json,math
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
L=json.loads((ROOT/'data/accordion_layout.json').read_text())
E=json.loads((ROOT/'data/accordion_exercises.json').read_text())['exercises']
OUT=ROOT/'asset-pack/png/reference';OUT.mkdir(parents=True,exist_ok=True)
PARTS={p['node']:p for p in L['keys']+L['buttons']}
FONT='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
BOLD='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
def f(n,b=False):return ImageFont.truetype(BOLD if b else FONT,n,index=1)
NAVY='#18324B';GRAY='#65778A';ORANGE='#C95629';CREAM='#FBFAF5';EDGE='#C7CDD1'
def text(d,p,s,n=27,c=NAVY,b=False,a='lt'):d.text(p,s,font=f(n,b),fill=c,anchor=a)
def canvas(title,sub,w=1600,h=1100):
 im=Image.new('RGB',(w,h),CREAM);d=ImageDraw.Draw(im)
 d.rectangle((0,0,w,158),fill=NAVY);text(d,(55,30),title,54,'white',True);text(d,(55,98),sub,26,'#CFDCEB')
 return im,d
def rounded(d,box,color,outline=None,r=12):d.rounded_rectangle(box,radius=r,fill=color,outline=outline,width=2)
def circle(d,c,r,color,stroke=None,w=2):
 d.ellipse((c[0]-r,c[1]-r,c[0]+r,c[1]+r),fill=color,outline=stroke,width=w)
def key_map(d,bounds,steps=None):
 x0,y0,x1,y1=bounds;ls=[k for k in L['keys'] if k['color']=='white'];s=(x1-x0)/24
 h=y1-y0;center={}
 for i,k in enumerate(ls):
  xa=x0+s*i;xb=xa+s-2
  rounded(d,(xa,y0,xb,y1),'#FFFFFF',EDGE,4)
  text(d,((xa+xb)/2,y1-38),k['note'],21,NAVY,a='mb')
  center[k['node']]=((xa+xb)/2,y0+h*.73)
 for k in [k for k in L['keys'] if k['color']=='black']:
  # Exact vertical physical center on JSON converted into diagram long-axis position
  a=x0+(.24-k['y'])/.020*s
  rounded(d,(a-.27*s,y0,a+.27*s,y0+h*.54),'#242A35','#161923',4)
  text(d,(a,y0+h*.42),k['note'].replace('#','♯'),18,'#FFF',a='mm')
  center[k['node']]=(a,y0+h*.20)
 if steps:
  grouped={}
  for st in steps:grouped.setdefault(st['node'],[]).append(st)
  for node,ss in grouped.items():
   x,y=center[node]
   for j,st in enumerate(ss):
    cy=y-52-j*49;circle(d,(x,cy),21,ORANGE,'#fff',2);text(d,(x,cy),str(st['n']),21,'white',True,'mm')
 return center
def bass_map(d,bounds,steps=None):
 x0,y0,x1,y1=bounds
 ys=[p['y'] for p in L['buttons']];lo,hi=min(ys),max(ys)
 pix=(x1-x0)/(.180-.132+.009);piy=(y1-y0)/(hi-lo+.020)
 center={}
 rowcolors=['#C2CBE8','#A6D0D0','#F6D1AE','#E6BAC2','#CCBDD9','#D2D8D8']
 for p in L['buttons']:
  x=x0+(p['x']-.132+.0045)*pix;y=y0+(hi-p['y']+.010)*piy
  radius=min(pix*.0036,piy*.0036)
  circle(d,(x,y),radius,rowcolors[p['row_index']],NAVY,1)
  if p['mark']:circle(d,(x,y),radius*.24,NAVY)
  center[p['node']]=(x,y)
 for r,name in enumerate(['CB','FB','MAJ','MIN','SEV','DIM']):
  x=x0+(.0045+.0096*r)*pix
  text(d,(x,y0-18),name,20,NAVY,True,'mb')
 if steps:
  grouped={}
  for st in steps:grouped.setdefault(st['node'],[]).append(st)
  for node,ss in grouped.items():
   x,y=center[node]
   circle(d,(x,y),24,ORANGE,'white',2)
   text(d,(x+32,y),'·'.join(str(s['n']) for s in ss),21,ORANGE,True,'lm')
 return center
def bass_map_horizontal(d,bounds,steps=None):
 # Display board rotated on paper so 20 columns have readable labels.
 x0,y0,x1,y1=bounds
 sx=(x1-x0)/20.5;sy=(y1-y0)/6.5
 r=min(sx,sy)*.33
 center={}
 rows=['CB','FB','MAJ','MIN','SEV','DIM']
 colors=['#C2CBE8','#A6D0D0','#F6D1AE','#E6BAC2','#CCBDD9','#D2D8D8']
 for p in L['buttons']:
  col=(.16125 if False else p['y']+.01875)/.015 # relative to C quarter shifts
  # 5th columns increase toward player's chin, right on page
  x=x0+(col+9.5)*sx;y=y0+(p['row_index']+.5)*sy
  circle(d,(x,y),r,colors[p['row_index']],NAVY,1);center[p['node']]=(x,y)
  if p['mark']:circle(d,(x,y),r*.2,NAVY)
 for i,row in enumerate(rows):text(d,(x0-18,y0+(i+.5)*sy),row,21,NAVY,True,'rm')
 if steps:
  grouped={}
  for st in steps:grouped.setdefault(st['node'],[]).append(st)
  for node,ss in grouped.items():
   x,y=center[node];circle(d,(x,y),r*1.22,ORANGE,'white',2)
   text(d,(x,y),'·'.join(str(s['n']) for s in ss),min(22,int(r*1.3)),'white',True,'mm')
 return center
for ex in E:
 im,d=canvas(ex['name_ko']+' · '+('왼손' if ex['hand']=='left' else '오른손'),
         '운지 단계표  |  배치도와 단계별 소리 · 손가락 번호 · 부품명')
 if ex['hand']=='right':
  key_map(d,(55,220,1545,560),ex['steps'])
 else:
  bass_map_horizontal(d,(145,205,1450,575),ex['steps'])
 st=ex['steps'];x=55;y=625;cardw=(1490-12*(len(st)-1))/len(st)
 for i,s in enumerate(st):
  a=x+i*(cardw+12);b=a+cardw
  rounded(d,(a,y,b,y+320),'white',EDGE,15)
  text(d,((a+b)/2,y+30),'단계 '+str(s['n']),24,GRAY,False,'mt')
  circle(d,((a+b)/2,y+115),48,ORANGE);text(d,((a+b)/2,y+115),str(s['finger']),44,'white',True,'mm')
  text(d,((a+b)/2,y+178),s['sound'].replace('#','♯'),36,NAVY,True,'mt')
  text(d,((a+b)/2,y+232),s['solfege'],25,NAVY,False,'mt')
  p=PARTS[s['node']];subtitle=('건반' if ex['hand']=='right' else p['row']+' '+('+' if p['col']>0 else '')+str(p['col']))
  text(d,((a+b)/2,y+274),subtitle,24,GRAY,False,'mt')
 text(d,(55,1000),'근거: '+ex['source'],22,GRAY)
 text(d,(55,1045),'참고 페이지: '+str(ex['page'])+' · 운지와 부품 위치 데이터 기준',22,GRAY)
 im.save(OUT/('chart_'+ex['clip'][3:]+'.png'))
# Finger-number anatomy map. A schematic educational legend, not a posed hand.
im,d=canvas('손가락 번호 지도','양손 공통 번호 · 엄지부터 소지까지 1–5')
for side,cx in [('오른손',1050),('왼손',550)]:
 palm=(cx-105,525,cx+105,830);rounded(d,palm,'#D8B6A2','#8D6355',80)
 sign=1 if side=='오른손' else -1
 for i,(dx,nm,h) in enumerate([(-88,'엄지',172),(-59,'검지',300),(0,'중지',345),(59,'약지',315),(115,'소지',250)]):
  x=cx+sign*dx
  low=700 if i==0 else 620
  high=low-h
  rounded(d,(x-24,high,x+24,low+45),'#E7C4AE','#9A7060',23)
  circle(d,(x,high-35),28,ORANGE)
  text(d,(x,high-35),str(i+1),29,'white',True,'mm')
  text(d,(x,high-85),nm,23,NAVY,True,'mm')
 text(d,(cx,875),side,38,NAVY,True,'mm')
text(d,(800,1000),'실제 3D 모델의 방향과 자세는 검수 뷰어에서 별도로 확인하세요.',28,GRAY,False,'mm')
im.save(OUT/'ref_finger_numbers.png')
im,d=canvas('손 관절 지도','WebXR 이름 체계 25개 관절 + forearm · 접촉 표식은 별도')
for j,(label,items) in enumerate([
 ('엄지',['metacarpal','phalanx-proximal','phalanx-distal','tip']),
 ('검지',['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip']),
 ('중지',['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip']),
 ('약지',['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip']),
 ('소지',['metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'])]):
 x=220+j*280
 text(d,(x,258),label,34,NAVY,True,'mm')
 for i,name in enumerate(items):
  y=360+i*90
  if i:d.line((x,y-70,x,y-20),fill=GRAY,width=5)
  circle(d,(x,y),19,'#6C9DB9',NAVY)
  text(d,(x,y+32),name,19,NAVY,False,'mm')
 x2=800
for i,(y,name) in enumerate([(875,'wrist'),(995,'forearm')]):
 circle(d,(800,y),25,ORANGE,NAVY);text(d,(845,y),name,26,NAVY,True,'lm')
 if i==0:d.line((800,901,800,969),fill=GRAY,width=5)
im.save(OUT/'ref_joint_map.png')
# metric diagram: model coordinates, not manufacturer drawings
im,d=canvas('아코디언 표준 모형 · 정면 배치','설계 데이터 mm · 본체는 모델 기준 425 mm (431 mm 외곽 추정값 보류)')
scale=1.4;cx=780;cy=620
def P(x,y):return (cx+float(x)*scale,cy-float(y)*scale)
def R(xlo,ylo,xhi,yhi,c,outline=NAVY):
 a=P(xlo,yhi);b=P(xhi,ylo);rounded(d,(a[0],a[1],b[0],b[1]),c,outline,8)
R(-230,-243,0,243,'#E4E7EA')
R(0,-243,90,243,'#862F36')
R(90,-243,195,243,'#E4E7EA')
for i in range(17):d.line((P(15+60*i/17,243),P(15+60*i/17,-243)),fill='#CE9299',width=2)
for k in L['keys']:
 y=k['y']*1000
 xl=k['x_free']*1000
 color='#fff' if k['color']=='white' else '#20252F';width=19 if k['color']=='white' else 11
 R(xl,y-width/2,-120,y+width/2,color)
for p in L['buttons']:
 x,y=P(p['x']*1000,p['y']*1000);circle(d,(x,y),3.6*scale,'#fff',NAVY)
def dim(a,b,label,shift=(0,0)):
 x1,y1=P(*a);x2,y2=P(*b);d.line((x1,y1,x2,y2),fill=ORANGE,width=4)
 for x,y in [(x1,y1),(x2,y2)]:circle(d,(x,y),5,ORANGE)
 text(d,((x1+x2)/2+shift[0],(y1+y2)/2+shift[1]),label,28,ORANGE,True,'mm')
dim((-230,-272),(195,-272),'425 mm',(0,30));dim((-260,-243),(-260,243),'486 mm',(-65,0))
text(d,(1490,245),'▲ +Y',30,NAVY,True,'rm');text(d,(1490,295),'+X ▶',30,NAVY,True,'rm')
text(d,(1490,375),'Treble / Accordion / Bass',25,GRAY,False,'rm')
im.save(OUT/'accordion-3d-설계-도면-1-정면.png')
im,d=canvas('건반 및 베이스 버튼 · 확대 단면','물리 부품 경계와 피벗 기준 · 치수는 mm')
# Key cross section
for j,(title,xl,xt,z,h) in enumerate([('흰건반',-230,-120,70,12),('검은건반',-185,-120,78,10)]):
 xbase=150 if j==0 else 850
 pts=[(xbase,300),(xbase+280,300),(xbase+280,380),(xbase,380)]
 rounded(d,(xbase,300,xbase+280,380),'#fff' if j==0 else '#262D38',NAVY)
 circle(d,(xbase+355,350),9,ORANGE)
 d.line((xbase+280,350,xbase+355,350),fill=NAVY,width=5)
 text(d,(xbase+140,245),title,42,NAVY,True,'mm')
 text(d,(xbase+140,435),f'{xt-xl} mm · 윗면 z={z}',29,NAVY,False,'mm')
 text(d,(xbase+355,385),'pivot',24,ORANGE,False,'mm')
text(d,(55,540),'베이스 정면 · 같은 줄 15 mm  |  줄 간격 9.6 mm  |  엇갈림 7.5 mm',35,NAVY,True)
for r in range(6):
 x=340+r*165
 for c in range(3):
  y=675+c*114-r*23
  circle(d,(x,y),32,'white',NAVY,3);text(d,(x,y),str(r+1),25,GRAY,False,'mm')
text(d,(800,1007),'버튼 직경 7.2 mm · 이동 4.5 mm · 윗면 z=99 mm · 닫힌 상태 기준',30,NAVY,False,'mm')
im.save(OUT/'accordion-3d-설계-도면-2-확대.png')
print('reference charts:',len(list(OUT.glob('*.png'))))
