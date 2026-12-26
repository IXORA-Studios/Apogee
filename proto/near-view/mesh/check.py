import numpy as np, json
from scipy.spatial import cKDTree; from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
rng=np.random.default_rng(0); unit=lambda a:a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def pts(V,F,n):
    q=V[F]; c=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); a=np.linalg.norm(c,axis=1); i=rng.choice(len(F),n,p=a/a.sum()); w=rng.dirichlet((1,1,1),n); return (q[i]*w[:,:,None]).sum(1),unit(c[i]),i
for n in('sea_level','vacuum'):
    d=np.load(n+'.npz'); P=d['P'].astype(float).copy(); P[:,2]-=.077; T=d['T']; O=d['O']; nm=json.load(open(n+'.json'))['names']; L=np.load(n+'_app.npz'); lp,_,_=pts(L['VP'],L['I'],2500000); tree=cKDTree(lp)
    T=T[O!=nm.index('Groove side')] if 'Groove side' in nm else T; O=d['O'][d['O']!=nm.index('Groove side')] if 'Groove side' in nm else O; p,nr,i=pts(P,T,160000); sc=rs.EmbreeScene(); TriangleMesh(sc,P[T].astype(np.float32)); see=np.zeros(len(p),bool)
    for s in(1,-1):
        for _ in range(24):
            r=unit(nr*s+unit(rng.normal(size=nr.shape))*.99); see|=sc.run((p+nr*s*4e-4).astype(np.float32),r.astype(np.float32),query='OCCLUDED')==-1
    e,_=tree.query(p[see]); o=O[T is None or i][see]; print(n,'visible points',see.sum(),'| median %.1f mm, 95%% %.1f, 99%% %.1f, worst %.1f | over 1 cm: %.2f%%'%(*(np.percentile(e,[50,95,99,100])*1000),100*(e>.0105).mean())); b=e>.0105; k,c=np.unique(o[b],return_counts=True); print('   where:',[(nm[a],int(x),round(float(e[b][o[b]==a].max()*1000))) for a,x in sorted(zip(k,c),key=lambda z:-z[1])[:8]])
