"""Akturk marks -> rectified training photos (iris made round) + test list"""
import json,cv2,numpy as np,os
K=json.load(open('rate4_key.json'));L=lambda *n:{r['id']:r for k in n for r in json.load(open(f'rate4/{k}.json'))}
E=L('E0','E1','E2','E3','E4','E5','E6');A,B=L('TA0','TA1'),L('TB0','TB1');ok=lambda r:all(r.get(k) for k in('a','b','ia','ib'));os.makedirs('real/ak_round',exist_ok=True)
rt=lambda r:(r['a']*r['b']/(r['ia']*r['ib']))**.5
D=[(i,rt(A[i]),rt(B[i])) for i in A if ok(A[i]) and i in B and ok(B[i])];T=[]
print('test both marked',len(D),'median diff',np.median([abs(a-b) for _,a,b in D]).round(4))
for i,a,b in D:
    if abs(a-b)<.04:
        k=K[i];x,y,w=k['view'];m=lambda q:(A[i][q]+B[i][q])/2;T.append((k['file'],x-w/2+m('ix')*w/100,y-w/2+m('iy')*w/100,(m('ia')*m('ib'))**.5*w/100,(a+b)/2,min(m('ib')/m('ia'),m('ia')/m('ib')),k['person']))
json.dump(T,open('ak_test.json','w'));print('test kept',len(T),'people',len({t[6] for t in T}))
tp={t[6] for t in T}|{K[i]['person'] for i in A};out=[];bad=[]
for i,r in E.items():
    k=K[i];assert k['person'] not in tp;x,y,w=k['view'];s=w/100
    if r['quality']=='unusable' and r.get('ia'): bad.append((k['file'],x-w/2+r['ix']*s,y-w/2+r['iy']*s,(r['ia']*r['ib'])**.5*s));continue
    if not ok(r) or r['quality']!='ok':continue
    im=cv2.imread(k['file']);th=np.radians(r.get('iangle') or 0);c,q=np.cos(th),np.sin(th);R=np.array([[c,-q],[q,c]]);M=R@np.diag([r['ia']*s,r['ib']*s])@R.T   # unit circle -> photo offset
    ic=np.array([x-w/2+r['ix']*s,y-w/2+r['iy']*s]);Rr=max(60,min(200,1.2*(r['ia']*r['ib'])**.5*s));N=int(Rr*6);g=(np.stack(np.meshgrid(np.arange(N),np.arange(N)),-1)-N/2+.5)/Rr;p=ic+g@M.T
    o=cv2.remap(im,np.float32(p[...,0]),np.float32(p[...,1]),1,borderMode=1);f=f'real/ak_round/{i}.png'
    v=(p[...,0]<0)|(p[...,1]<0)|(p[...,0]>im.shape[1]-1)|(p[...,1]>im.shape[0]-1);cols=np.nonzero(~v.any(0))[0];cv2.imwrite(f,o)
    pc=np.linalg.solve(M,np.array([(r['cx']-r['ix'])*s,(r['cy']-r['iy'])*s]))*Rr+N/2-.5;out.append(dict(src='ak',person=k['person'],file=os.path.abspath(f),iris=[N/2-.5,N/2-.5,Rr],pupil=[float(pc[0]),float(pc[1]),rt(r)*Rr]))
json.dump(out,open('mix/ak_train.json','w'));json.dump(bad,open('ak_bad.json','w'));print('train',len(out),'people',len({d['person'] for d in out}),'hidden',len(bad))
tr=json.load(open('mix/train2.json'));json.dump(out+[d for d in tr if d['src']=='iphone'],open('mix/train3.json','w'))
C=[]
for d in out[:60]:
    im=cv2.imread(d['file']);ix,iy,ir=d['iris'];cv2.circle(im,(int(ix),int(iy)),int(ir),(0,255,0),1);cv2.circle(im,(int(d['pupil'][0]),int(d['pupil'][1])),int(d['pupil'][2]),(0,255,255),1);h=int(1.3*ir);C.append(cv2.resize(im[int(iy)-h:int(iy)+h,int(ix)-h:int(ix)+h],(128,128),interpolation=3))
cv2.imwrite('lab/akround.jpg',np.vstack([np.hstack(C[k:k+12]) for k in range(0,60,12)]))
