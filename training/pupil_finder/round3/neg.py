"""Things that are not eyes: crops of everyday photos where the app's own search would look (dark round thing between lighter sides), plus random places.
  python neg.py make | python neg.py test MODEL...   (test = photos never trained on)"""
import json,sys,os,cv2,numpy as np
from multiprocessing import Pool
cv2.setNumThreads(1);O=list(json.load(open('real/coco/list.json')).values());O=[o for o in O if os.path.exists('real/coco/img/'+o['file'])]
def cands(im,top=12,W=240):
    h,w=im.shape[:2];s=W/w;g=cv2.blur(cv2.resize(im,(W,int(h*s)),interpolation=3)[:,:,1],(3,3)).astype(np.float32);L=[]
    for r in range(8,46,3):
        if 2.8*r>min(g.shape):break
        n=int(1.4*r)+1;y,x=np.mgrid[-n:n+1,-n:n+1]/r;q=np.hypot(x,y);ins=(q<.85).astype(np.float32);l=((q>1.12)&(q<1.4)&(abs(y)<.35)&(x<0)).astype(np.float32);rr=l[:,::-1]
        a,b,c=(cv2.filter2D(g,-1,k/k.sum(),borderType=cv2.BORDER_REPLICATE) for k in(ins,l,rr));z=np.minimum(b,c)-a;z[:n]=z[-n:]=-99;z[:,:n]=z[:,-n:]=-99
        m=(z==cv2.dilate(z,np.ones((2*(r//2)+1,)*2)))&(z>12)
        for yy,xx in zip(*np.nonzero(m)):L.append((z[yy,xx],xx/s,yy/s,r/s))
    L.sort(reverse=True);out=[]
    for z,x,y,r in L:
        if all(np.hypot(x-a[1],y-a[2])>.5*r or abs(np.log(r/a[3]))>.35 for a in out):out.append((z,x,y,r))
        if len(out)>=top:break
    return out
def cut(im,x,y,r):
    k=128/(2.8*r);im=cv2.GaussianBlur(im,(0,0),.45/k) if k<.8 else im;return cv2.warpAffine(im,np.float32([[k,0,63.5-x*k],[0,k,63.5-y*k]]),(128,128),flags=1,borderMode=1)
def hasEye(o,x,y,r):
    E=o['eyes']
    if not E:return False
    d=[np.hypot(a[0]-b[0],a[1]-b[1]) for a in E for b in E if a is not b];d=min([q for q in d if q>0] or [0]);h=1.5*r
    return any(abs(e[0]-x)<h+4 and abs(e[1]-y)<h+4 for e in E) and (len(E)<2 or r<.5*d)
def one(a):
    if cv2.imread('real/coco/img/'+a[1]['file']) is None:return []
    i,o=a;rng=np.random.default_rng([9,i]);im=cv2.imread('real/coco/img/'+o['file']);h,w=im.shape[:2];C=[(x,y,r*np.exp(rng.normal(.2,.3))) for _,x,y,r in cands(im)]
    if o['split'][0]=='v':C=[(x,y,r*k) for _,x,y,r in cands(im) for k in(1,1.5,2.2)]
    else:C=[(x+rng.normal(0,.15)*r,y+rng.normal(0,.15)*r,r) for x,y,r in C]+[(rng.uniform(0,w),rng.uniform(0,h),np.exp(rng.uniform(np.log(10),np.log(.35*h)))) for _ in range(6)]
    return [(cut(im,*c)[:,:,::-1],c) for c in C if not hasEye(o,*c)] if o['split'][0]=='t' else [None if hasEye(o,*c) else cut(im,*c)[:,:,::-1] for c in C]
def akt(a):
    i,L=a;rng=np.random.default_rng([10,i]);im=cv2.imread(L['file']);h,w=im.shape[:2];x,y,r=L['xyr'];o=[]
    for _ in range(40):
        q=r*np.exp(rng.uniform(-1,.5));u,v=rng.uniform(0,w),rng.uniform(0,h)
        if max(abs(u-x),abs(v-y))>1.5*q+1.5*r and len(o)<8:o.append((cut(im,u,v,q)[:,:,::-1],0))
    return o
def good(m,d):
    a=(m[:,0]>.5);p=(m[:,1]>.5);A=a.sum((1,2));P=p.sum((1,2));g=np.arange(128);c=lambda b,n:np.stack([(b.sum(1)*g).sum(1),(b.sum(2)*g).sum(1)],1)/np.maximum(n,1)[:,None]
    r=np.sqrt(P/np.maximum(A,1));off=np.linalg.norm(c(p,P)-c(a,A),axis=1)/np.sqrt(np.maximum(A,1)/np.pi);return (A>600)&(r>.08)&(r<.75)&(off<.25)&(d<.05)
if __name__=='__main__':
    if sys.argv[1]=='make':
        T=[(i,o) for i,o in enumerate(O) if o['split'][0]=='t'];K=json.load(open('rate4_key.json'));tp={k['person'] for k in K.values() if k['set']=='T'};A=[(i,r) for i,r in enumerate(json.load(open('ak_found.json'))) if r['person'] not in tp and r['doubt']<.06]
        with Pool(4) as p:X=[c[0] for b in p.imap_unordered(one,T,8) for c in b]+[c[0] for b in p.imap_unordered(akt,A,8) for c in b]
        X=np.stack(X)[np.random.default_rng(0).permutation(len(X))];os.makedirs('data/neg',exist_ok=True);np.save('data/neg/x.npy',X);np.save('data/neg/y.npy',np.zeros((len(X),2,128,16),np.uint8));print(X.shape)
    else:
        import onnxruntime as ort
        V=[(i,o) for i,o in enumerate(O) if o['split'][0]=='v']
        if not os.path.exists('data/negval.npz'):
            with Pool(4) as p:R=p.map(one,V,4)
            X=[];I=[]
            for n,b in enumerate(R):
                for j,c in enumerate(b):
                    if c is not None:X.append(c);I.append((n,j//3))
            np.savez('data/negval.npz',x=np.stack(X),i=np.array(I),p=np.array([o['person'] for _,o in V]))
        D=np.load('data/negval.npz');X,I,P=D['x'],D['i'],D['p']
        for f in sys.argv[2:]:
            N=ort.InferenceSession(f);G=[]
            for k in range(0,len(X),128):m,d=N.run(None,{'image':X[k:k+128].transpose(0,3,1,2).astype(np.float32)/255});G.append(good(m,d))
            G=np.concatenate(G);n=len(P);a1=np.zeros(n,bool);an=np.zeros(n,bool);a1[I[G&(I[:,1]==0),0]]=1;an[I[G,0]]=1
            print(f'{f}: photos fooled at the first guess {a1.mean():.1%} (people {a1[P].mean():.1%}), at any of 12 guesses {an.mean():.1%}; crops {G.mean():.2%} of {len(G)}',flush=True)
            if f==sys.argv[2]:
                S=[X[i] for i in np.nonzero(G)[0][:84]];S+=[np.zeros((128,128,3),np.uint8)]*(-len(S)%14);cv2.imwrite('lab/fooled.jpg',np.vstack([np.hstack(S[k:k+14]) for k in range(0,len(S),14)])[:,:,::-1])
