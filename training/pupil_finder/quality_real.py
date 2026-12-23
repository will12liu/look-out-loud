"""Collect real photos for the 'how unsure am I' training. The raters were Claude agents (AI), not people. They said ok / low / unusable for each photo.
-> data/qr: crops (several per photo, slightly different framing and blur), true ratio (or -1 when nobody could see the pupil edge)
   data/qt: the same for TEST people (used only for the final score): both raters ok vs both raters unusable"""
import json,cv2,numpy as np,os,sys
from track_video import Eye
K=json.load(open('rate2_key.json'));E=Eye('m7_6.onnx');rng=np.random.default_rng(0);REF=json.load(open('ref_iphone.json'))
def rows(fs):return [r for f in fs for r in json.load(open(f'rate2/{f}.json'))]
def crops(r,n):
    k=K[r['id']];x,y,w=k['view'];im=cv2.imread(k['file']);o=[]
    if r['ir']:cx,cy,R=x-w/2+r['ix']*w/100,y-w/2+r['iy']*w/100,r['ir']*w/100
    else:cx,cy,R=x,y,w/2.5
    for _ in range(n):
        c=E.crop(im,cx+rng.normal(0,.05)*R*(n>1),cy+rng.normal(0,.05)*R*(n>1),R*(rng.uniform(1.3,1.7) if n>1 else 1.4))
        if n>1 and rng.random()<.5:c=c[:,::-1]
        if n>1:c=np.clip((c/255.)**np.exp(rng.normal(0,.2))*np.exp(rng.normal(0,.1,3))*255,0,255).astype(np.uint8)
        o.append(c[:,:,::-1].copy())
    return o
val={'002','010','019','026','035','057'}
X=[];T=[];Q=[]
for r in rows(['F0','F1','F2','N0','N1','N2','N3','P0','P1','P2','P3']):
    if K[r['id']]['person'] in val:continue
    for c in crops(r,8):X.append(c);T.append(r['r']/r['ir'] if r['r'] and r['ir'] else -1);Q.append(r['quality'])
os.makedirs('data/qr',exist_ok=True);np.savez('data/qr/d.npz',x=np.array(X),t=np.array(T),q=np.array(Q));print(len(X))
X=[];T=[]
A={r['id']:r for r in rows(['TA0','TA1'])}
for i,r in REF['ok'].items():X+=crops(dict(r,id=i),1);T.append(r['r']/r['ir'])
for i in REF['bad']:X+=crops(A[i],1);T.append(-1)
os.makedirs('data/qt',exist_ok=True);np.savez('data/qt/d.npz',x=np.array(X),t=np.array(T));print(len(X))
