import json,random,os,urllib.request
from concurrent.futures import ThreadPoolExecutor
random.seed(3);B='https://s3.amazonaws.com/images.cocodataset.org/';O={}
AN=set(range(16,26))
for sp,np_,no in(('val2017',420,180),('train2017',1900,900)):
    d=json.load(open(f'real/coco/x/annotations/instances_{sp}.json'));I={i['id']:i for i in d['images'] if i['license'] in(4,5,7,8)};c={}
    for a in d['annotations']:
        if a['image_id'] in I:c.setdefault(a['image_id'],[]).append((a['category_id'],a['area']))
    k=json.load(open(f'real/coco/x/annotations/person_keypoints_{sp}.json'));E={}
    for a in k['annotations']:
        if a['image_id'] in I:
            q=a['keypoints'];E.setdefault(a['image_id'],[]).append([q[3:6],q[6:9]])
    ids=[i for i in I if not any(x[0] in AN for x in c.get(i,[]))];random.shuffle(ids)
    P=[i for i in ids if any(x[0]==1 and x[1]>15000 for x in c.get(i,[]))][:np_];N=[i for i in ids if not any(x[0]==1 for x in c.get(i,[]))][:no]
    for i in P+N:O[i]=dict(split=sp,file=I[i]['file_name'],flickr=I[i].get('flickr_url'),lic=I[i]['license'],eyes=[e for p in E.get(i,[]) for e in p if e[2]>0],person=i in set(P) if 0 else i in P)
os.makedirs('real/coco/img',exist_ok=True)
def g(v):
    f='real/coco/img/'+v['file']
    if not os.path.exists(f):
        try:open(f,'wb').write(urllib.request.urlopen(B+v['split']+'/'+v['file'],timeout=30).read())
        except Exception as e:return 1
    return 0
with ThreadPoolExecutor(32) as p:print(len(O),'failed',sum(p.map(g,O.values())))
json.dump(O,open('real/coco/list.json','w'))
