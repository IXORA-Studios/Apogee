# Light version of one engine: turned parts rebuilt with even segments, castings and pipes simplified, small parts baked away, hidden faces removed.
import numpy as np, json, subprocess, sys, re
from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
n, TOL, SMALL = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]); SEG = int(sys.argv[4]) if len(sys.argv)>4 else 72
Z0=.077
d=np.load(n+'.npz'); j=json.load(open(n+'.json')); P=d['P'].copy(); P[:,2]-=Z0; T=d['T']; O=d['O']; names=j['names']
# ---- turned parts: name -> which way the wall faces
LATHE = {'sea_level': {'Bell, outside':1,'Bell, inside':-1,'Bell rim':1,'Cone':1,'Cone, lower band':1},
         'vacuum': {'Upper bell, outside':1,'Bell to ring, smooth run':1,'Junction ring':1,'Junction skirt':1,'Junction skirt, bare lower part':1,'Extension, inside':-1,'Extension rim':1,'Upper bell, inside':-1}}[n]
ANYL = re.compile(r'Bell coolant ring|Throat ring|Upper chamber ring|Exit ring, part') # rings: keep the simplifier, tighter
DROP = re.compile(r'Groove side|Extension bay|Strap lug|Ring bolt|Extension, outer skin|Inside joint|bolt(?! cover)|screw|Lockwire|rivet|Fine slot|Plate hole|Cover joint|bore$|Window seat|Low nut|(?<!inlet )seal ring|plug crown|Chamber end', re.I)
KEEPSMALL = re.compile(r'^Stud \d', re.I)
VV=[];TT=[];part=[];base=0; rep=[]
def add(v,t,k,r=0):
    global base
    VV.append(np.asarray(v,np.float32));TT.append(np.asarray(t,np.int64)+base);part.append(np.full(len(t),k));rep.append(np.full(len(t),r));base+=len(v)
def profile(k):
    """outline of a turned part as an ordered (r,z) line, thinned to `tol`"""
    t=T[O==k]; v=P[np.unique(t)]; a=np.arctan2(v[:,1],v[:,0]); r=np.hypot(v[:,0],v[:,1])
    a0=np.unique(np.round(a,4)); 
    # one meridian: take the vertices at the most common angle and walk along the mesh edges
    vals,c=np.unique(np.round(a,3),return_counts=True); pick=np.abs(np.round(a,3)-vals[c.argmax()])<1.5e-3; ids=np.unique(t)[pick]; s=set(ids.tolist()); E={}
    for x in t[np.isin(t,ids).sum(1)>=2]:
        for p,q in((x[0],x[1]),(x[1],x[2]),(x[2],x[0])):
            if p in s and q in s: E.setdefault(p,set()).add(q);E.setdefault(q,set()).add(p)
    ends=[p for p in E if len(E[p])==1]; cur=ends[0] if ends else next(iter(E)); line=[cur]; seen={cur}
    while True:
        nx=[q for q in E[cur] if q not in seen]
        if not nx: break
        cur=nx[0]; seen.add(cur); line.append(cur)
    if not ends: line.append(line[0])
    return np.array([[np.hypot(P[q,0],P[q,1]),P[q,2]] for q in line])
def thin(l,tol):
    if len(l)<3: return l
    a,b=l[0],l[-1]; ab=b-a; L=np.hypot(*ab); d=np.abs(ab[0]*(l[:,1]-a[1])-ab[1]*(l[:,0]-a[0]))/L if L>1e-6 else np.hypot(*(l-a).T); i=d.argmax()
    return np.vstack([thin(l[:i+1],tol)[:-1],thin(l[i:],tol)]) if d[i]>tol else np.array([a,b])
prof={}
def turn(l,seg,out,k):
    # corrects the radius so that the flat facets straddle the true circle
    f=2/(1+np.cos(np.pi/seg)); A=np.arange(seg)*2*np.pi/seg; m=len(l); v=np.stack([np.outer(np.cos(A),l[:,0]*f),np.outer(np.sin(A),l[:,0]*f),np.tile(l[:,1],(seg,1))],-1).reshape(-1,3); t=[]
    for s in range(seg):
        for i in range(m-1):
            a,b,c,e=s*m+i,s*m+i+1,((s+1)%seg)*m+i+1,((s+1)%seg)*m+i; t+=[(a,e,c),(a,c,b)]
    t=np.array(t); q=v[t]; nn=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); rad=q.mean(1); rad[:,2]=0
    if (np.sign((nn*rad).sum(1)).sum()>0)!=(out>0): t=t[:,::-1]
    ar=np.linalg.norm(nn,axis=1)>1e-10; add(v,t[ar],k,1); prof[k]=(np.c_[l[:,0]*f,l[:,1]].tolist(),seg,out)
stats={}
if n=='vacuum':   # the ribbed skin: a plain cone between the rib crests and the skin; ribs and straps come from one baked 5-degree strip
    k=names.index('Extension, outer skin'); l=profile(k); l=l[l[:,1].argsort()]; bay=P[T[O==next(i for i,x in enumerate(names) if x.startswith('Extension bay'))].ravel()]; rb=np.hypot(bay[:,0],bay[:,1]); base_r=np.interp(bay[:,2],l[:,1],l[:,0]); up=np.percentile(rb-base_r,98); print('ribs stand',round(up*1000,1),'mm; strip',bay[:,2].min(),bay[:,2].max())
    l2=l[(l[:,1]>=bay[:,2].min()-.004)&(l[:,1]<=bay[:,2].max()+.004)].copy(); l2[:,0]+=up*.8; l2=thin(l2,.0009); print('extension rows',len(l2)); turn(l2,72,1,k); rep[-1][:]=2
for nm,s in LATHE.items():
    if nm not in names: print('no',nm); continue
    k=names.index(nm); l=thin(profile(k),.0012 if 'ing' not in nm else .0016); turn(l,72 if n=='vacuum' else SEG,s,k); stats[nm]=len(l)
print('turned parts, rows:',stats)
sv=[];si=[];sj=[];vo=io=0;ks=[]; small=0
order=np.argsort(O,kind='stable'); bnd=np.searchsorted(O[order],np.arange(len(names)+1))
for k,nm in enumerate(names):
    if nm in LATHE or DROP.search(nm): continue
    t=T[order[bnd[k]:bnd[k+1]]]
    if not len(t): continue
    u,inv=np.unique(t,return_inverse=True); v=P[u]; size=np.linalg.norm(v.max(0)-v.min(0))
    if size<SMALL/1000 and not KEEPSMALL.search(nm): small+=1; continue
    # weld, so the simplifier sees closed surfaces
    q,iv=np.unique(np.round(v,6),axis=0,return_inverse=True); t=iv.ravel()[inv.reshape(-1,3)]
    tol=TOL if size>.12 else TOL*.7
    if ANYL.search(nm): tol=TOL*.75
    if KEEPSMALL.search(nm): tol=2.2
    sv.append(q.astype(np.float32));si.append((t).astype(np.uint32));sj.append([vo,len(q),io,len(t),tol]);vo+=len(q);io+=len(t);ks.append(k)
np.concatenate(sv).astype(np.float32).tofile('t.sv');np.concatenate(si).tofile('t.si');json.dump(sj,open('t.sj','w')); subprocess.run(['node','simp.mjs','t','t'],check=True)
so=np.fromfile('t.so',np.uint32).reshape(-1,3); ends=json.load(open('t.se')); V=np.concatenate(sv); a=0
for k,e in zip(ks,ends): 
    if e>a: t=so[a:e]; u,iv=np.unique(t,return_inverse=True); add(V[u],iv.reshape(-1,3),k)
    a=e
V=np.concatenate(VV);F=np.concatenate(TT);K=np.concatenate(part);REP=np.concatenate(rep); print('before culling',len(F),'| small parts baked away',small)
# ---- hidden faces: keep a face if any of its sample points can see out (never cull the repeated strips or turned walls' own rows)
sc=rs.EmbreeScene(); TriangleMesh(sc,V[F]); rng=np.random.default_rng(1); q=V[F]; nn=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); ar=np.linalg.norm(nn,axis=1); nn/=np.maximum(ar,1e-12)[:,None]; vis=np.zeros(len(F),bool)
for it in range(260):
    w=rng.dirichlet((1,1,1),len(F)); o=(q*w[:,:,None]).sum(1); r=rng.normal(size=(len(F),3)); r/=np.linalg.norm(r,axis=1,keepdims=True); dr=nn+r*.999; dr/=np.linalg.norm(dr,axis=1,keepdims=True)
    todo=~vis; h=sc.run((o+nn*2e-4)[todo].astype(np.float32),dr[todo].astype(np.float32),query='OCCLUDED'); vis[np.flatnonzero(todo)[h==-1]]=True
keep=(vis|(REP>0))&(ar>1e-9); F,K,REP=F[keep],K[keep],REP[keep]; print(n,'low mesh',len(F),'triangles; by kind',{int(r):int((REP==r).sum()) for r in np.unique(REP)})
top=np.bincount(K,minlength=len(names)); print([(names[i],int(top[i])) for i in top.argsort()[::-1][:16]])
np.savez(n+'_low.npz',V=V,F=F,K=K,REP=REP); json.dump({str(k):v for k,v in prof.items()},open(n+'_prof.json','w'))
