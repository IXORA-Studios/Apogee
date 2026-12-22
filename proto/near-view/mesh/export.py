import numpy as np, json, subprocess, sys
def octa(n):
    n=n/np.abs(n).sum(1,keepdims=True); s=np.where(n[:,:2]>=0,1,-1); return np.where(n[:,2:]<0,(1-np.abs(n[:,1::-1]))*s,n[:,:2])
def keep(l,tol):   # which rows of an outline are needed to stay within tol
    def go(a,b):
        if b-a<2: return [a]
        p,q=l[a],l[b]; ab=q-p; L=np.hypot(*ab); m=l[a+1:b]; d=np.abs(ab[0]*(m[:,1]-p[1])-ab[1]*(m[:,0]-p[0]))/L if L>1e-6 else np.hypot(*(m-p).T); i=d.argmax()
        return go(a,a+1+i)+go(a+1+i,b) if d[i]>tol else [a]
    return go(0,len(l)-1)+[len(l)-1]
for n in('sea_level','vacuum'):
    d=np.load(n+'_app.npz'); I,REP,K,SGC,ROW=d['I'],d['REP'],d['K'],d['SGC'],d['ROW']; prof={int(k):v for k,v in json.load(open(n+'_prof.json')).items()}; nm=json.load(open(n+'.json'))['names']
    sw=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],-1); p,nr,t=sw(d['VP']),sw(d['VN']),sw(d['VT'])
    # turned parts at a distance: the same points, fewer slices and rows, inner and outer walls cut alike so they never cross
    look={}
    for f in np.flatnonzero(REP>0):
        k=K[f]; a=int(ROW[f].min()); m=np.nanmin(SGC[f])
        for c in range(3): look[(k,int(round(SGC[f,c]))%prof[k][1] if SGC[f,c]>m else int(m)%prof[k][1],int(ROW[f,c]),a,SGC[f,c]>m)]=I[f,c]
    def turned(step,tol,only=None):
        out=[]
        for k,(l,seg,o) in prof.items():
            l=np.array(l); st=1 if nm[k]=='Extension, outer skin' and step<5 else step; st=st if seg%st==0 else {3:4,6:8}.get(st,4); rows=keep(l,tol); ref=None
            for s in range(0,seg,st):
                for a,b in zip(rows[:-1],rows[1:]):
                    g=lambda ss,r,iv,end: look.get((k,ss%seg,r,iv,end))
                    q=[g(s,a,a,False),g(s+st,a,a,True),g(s+st,b,b-1,True),g(s,b,b-1,False)]
                    if any(x is None for x in q): continue
                    v=p[q]; m=np.cross(v[1]-v[0],v[2]-v[0])+np.cross(v[2]-v[0],v[3]-v[0]); 
                    if (m*nr[q].sum(0)).sum()<0: q=q[::-1]
                    for tr in((q[0],q[1],q[2]),(q[0],q[2],q[3])):
                        w=p[list(tr)]
                        if np.linalg.norm(np.cross(w[1]-w[0],w[2]-w[0]))>1e-9: out.append(tr)
        return np.array(out,np.uint32)
    rest=I[REP==0].astype(np.uint32); t1,t2=turned(3,.004),turned(6,.022)
    np.concatenate([p,nr,d['VU']*3],1).astype(np.float32).tofile('e.v'); I.astype(np.uint32).tofile('e.i'); rest.tofile('e.r'); t1.tofile('e.t1'); t2.tofile('e.t2')
    out=json.loads(subprocess.run(['node','lod.mjs','e',str(len(p))],capture_output=True,text=True,check=True).stdout); idx=np.fromfile('e.o',np.uint32); rm=np.fromfile('e.m',np.uint32); o=np.empty(len(p),np.int64); o[rm]=np.arange(len(p))
    ins=np.zeros(len(p),bool); ins[I[np.isin(K,[i for i,x in enumerate(nm) if x in('Bell, inside','Extension, inside','Upper bell, inside','Inside joint')])].ravel()]=True
    p,nr,t,uv,sg,ins=p[o],nr[o],t[o],d['VU'][o],d['SG'][o],ins[o]; lo,hi=p.min(0),p.max(0); b=np.zeros(len(p),dtype=[('p','<u2',4),('n','<i2',2),('t','<i2',2),('u','<u2',2)])
    b['p'][:,:3]=np.round((p-lo)/(hi-lo)*65535); b['p'][:,3]=np.where(sg>0,32768,0)+np.where(ins,16384,0); b['n']=np.round(octa(nr)*32767); b['t']=np.round(octa(t)*32767); b['u']=np.round(uv*65535)
    open(n+'.bin','wb').write(b.tobytes()+idx.astype('<u2').tobytes()); json.dump(dict(verts=len(p),stride=20,lo=lo.tolist(),hi=hi.tolist(),lods=out),open(n+'.mesh.json','w')); print(n,[x[1]//3 for x in out],'turned',len(t1),len(t2),(len(b)*20+len(idx)*2)//1024,'KB')
