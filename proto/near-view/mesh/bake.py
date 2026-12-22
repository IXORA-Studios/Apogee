import numpy as np, json, sys, time, xatlas
from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
from scipy import ndimage as nd; from PIL import Image
n=sys.argv[1]; W=2048; t0=time.time(); Z0=.077
L=np.load(n+'_low.npz'); V,F,K,REP=L['V'].astype(np.float64),L['F'],L['K'],L['REP']; prof={int(k):v for k,v in json.load(open(n+'_prof.json')).items()}
d=np.load(n+'.npz'); j=json.load(open(n+'.json')); names=j['names']; P=d['P'].copy(); P[:,2]-=Z0; T,N,M,O=d['T'],d['N'],d['M'],d['O']
unit=lambda a:a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
# ---- corner normals of the light mesh: smooth across edges that bend less than 48 degrees, within one part
q=V[F]; fn=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); fu=unit(fn)
_,wid=np.unique(np.c_[np.round(V[F].reshape(-1,3),5),np.repeat(K,3)],axis=0,return_inverse=True); wid=wid.ravel()
e1=unit(np.roll(q,-1,1)-q); e2=unit(np.roll(q,1,1)-q); ang=np.arccos(np.clip((e1*e2).sum(-1),-1,1)).ravel()
o=np.argsort(wid,kind='stable'); b=np.r_[0,np.flatnonzero(np.diff(wid[o]))+1,len(o)]; CN=np.empty((len(o),3)); cr=np.cos(np.radians(48))
for a,z in zip(b[:-1],b[1:]):
    c=o[a:z]; f=c//3; ff=fu[f]; m=(ff@ff.T)>cr; CN[c]=(m[:,:,None]*(ff*ang[c][:,None])[None]).sum(1)
CN=unit(CN).reshape(-1,3,3)
# ---- texture layout: turned parts in bands (full circles outside, one repeated slice inside), the rest unwrapped
uvw=np.zeros((len(F),3,2)); bands=[]; y=4; SGC=np.full((len(F),3),-1.); ROW=np.full((len(F),3),-1)
def cornersOf(k):
    l,seg,out=prof[k]; l=np.array(l); f=np.flatnonzero((K==k)&(REP>0)); p=V[F[f]]; r=np.hypot(p[...,0],p[...,1]); i=np.argmin((r[...,None]-l[:,0])**2+(p[...,2][...,None]-l[:,1])**2,-1); s=np.r_[0,np.cumsum(np.hypot(*np.diff(l,axis=0).T))]
    a=np.arctan2(p[...,1],p[...,0]); a[r<1e-6]=np.nan; seg_=np.round(a/(2*np.pi)*seg)%seg; lo=np.nanmin(seg_,1); hi=np.nanmax(seg_,1); wrap=(hi-lo)>seg/2; seg_=np.where(wrap[:,None]&(seg_<seg/2),seg_+seg,seg_); return f,i,s,seg_,seg,out
x=4; rowh=0
for k in sorted(prof,key=lambda k:-prof[k][2]):
    f,i,s,sg,seg,out=cornersOf(k); nm=names[k]; big=s[-1]
    if REP[f[0]]==2: w,h,per=1500,96,1       # ribs: one 5-degree slice laid on its side
    elif out>0 and big>.12: w,h,per=1016,int(np.clip(big*210,24,300)),seg
    elif out>0: w,h,per=1016,int(np.clip(big*260,12,48)),seg
    else: w,h,per=40,int(np.clip(big*200,64,280)),4
    if x+w+4>W: x=4; y+=rowh+8; rowh=0
    base=np.floor(np.nanmin(sg,1)/per)*per; u=(np.nan_to_num(sg,nan=0)-base[:,None])/per; v=s[i]/big
    if REP[f[0]]==2: uvw[f]=np.stack([x+.5+v*(w-1),y+.5+u*(h-1)],-1)
    else: uvw[f]=np.stack([x+.5+u*(w-1),y+.5+v*(h-1)],-1)
    SGC[f]=sg; ROW[f]=i
    bands.append((nm,x,y,w,h)); x+=w+8; rowh=max(rowh,h)
y+=rowh+8; top=int(np.ceil(y/4)*4)
g=np.flatnonzero(REP==0); key=np.c_[np.round(V[F[g]].reshape(-1,3),5),np.round(CN[g].reshape(-1,3),2),np.repeat(K[g],3)]; _,fi,iv=np.unique(key,axis=0,return_index=True,return_inverse=True); vv=V[F[g]].reshape(-1,3)[fi]; vn=CN[g].reshape(-1,3)[fi]; ff=iv.reshape(-1,3)
at=xatlas.Atlas(); at.add_mesh(vv.astype(np.float32),ff.astype(np.uint32),vn.astype(np.float32)); co=xatlas.ChartOptions(); co.max_cost=9.; co.normal_deviation_weight=1.2; co.normal_seam_weight=.6; co.roundness_weight=.01; co.straightness_weight=3.; co.max_iterations=4; po=xatlas.PackOptions(); po.padding=3; po.rotate_charts=True; po.bruteForce=False; po.resolution=W-8; po.texels_per_unit=0; po.bilinear=True
lo,hi=150.,1200.   # texels per metre: the densest that packs into one square
for _ in range(7):
    m=(lo+hi)/2; a2=xatlas.Atlas(); a2.add_mesh(vv.astype(np.float32),ff.astype(np.uint32),vn.astype(np.float32)); po.texels_per_unit=m; a2.generate(co,po); print('  try',round(m),a2.width,a2.height,a2.atlas_count,a2.chart_count); ok=a2.atlas_count==1 
    if ok: lo=m; best=a2
    else: hi=m
vm,ix,uv=best[0]; H=top+best.height+8; H=int(np.ceil(H/4)*4); uvw[g]=(uv*np.array([best.width,best.height])+np.array([4,top+4]))[ix.reshape(-1,3)]
print(n,'atlas',W,'x',H,'| charts',best.chart_count,'| texels per metre',round(lo),'| fill',round(float(best.utilization),2) if not hasattr(best.utilization,'__len__') else best.utilization)
# ---- vertices: unique by position, normal, uv; tangents
allk=np.c_[np.round(V[F].reshape(-1,3),5),np.round(CN.reshape(-1,3),3),np.round(uvw.reshape(-1,2),2)]; _,fi,iv=np.unique(allk,axis=0,return_index=True,return_inverse=True); iv=iv.ravel(); I=iv.reshape(-1,3); VP=V[F].reshape(-1,3)[fi]; VN=CN.reshape(-1,3)[fi]; VU=uvw.reshape(-1,2)[fi]/np.array([W,H])
p=VP[I];w=VU[I];d1=p[:,1]-p[:,0];d2=p[:,2]-p[:,0];w1=w[:,1]-w[:,0];w2=w[:,2]-w[:,0]; det=w1[:,0]*w2[:,1]-w2[:,0]*w1[:,1]; det=np.where(np.abs(det)<1e-14,1e-14,det); tg=(d1*w2[:,1:2]-d2*w1[:,1:2])/det[:,None]; bt=(d2*w1[:,0:1]-d1*w2[:,0:1])/det[:,None]; tg=unit(tg);bt=unit(bt)
VT=np.zeros_like(VP);VB=np.zeros_like(VP)
for c in range(3): np.add.at(VT,I[:,c],tg);np.add.at(VB,I[:,c],bt)
VT=unit(VT-VN*(VT*VN).sum(1,keepdims=True)); bad=~np.isfinite(VT).all(1)|(np.linalg.norm(VT,axis=1)<.5); VT[bad]=unit(np.cross(VN[bad],[.3,.7,.2])); SG=np.where((np.cross(VN,VT)*VB).sum(1)<0,-1.,1.)
print('vertices',len(VP),'triangles',len(I))
# ---- raster: which triangle and where, for every texel (first triangle wins, so repeated slices bake once)
tri=np.full((H,W),-1,np.int32); bc=np.zeros((H,W,3),np.float32); px=VU*np.array([W,H]); order=np.arange(len(I))
# a repeated slice is baked where nothing stands in front of it: near 25 degrees
cen=np.degrees(np.arctan2(p[:,:,1].mean(1),p[:,:,0].mean(1)))%360; order=np.argsort(np.where(REP==2,np.abs(cen-27.5),0),kind='stable')
for f in order:
    a=px[I[f]]; x0,y0=np.floor(a.min(0)-1).astype(int);x1,y1=np.ceil(a.max(0)+1).astype(int); x0=max(x0,0);y0=max(y0,0);x1=min(x1,W-1);y1=min(y1,H-1)
    X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); D=(a[1,1]-a[2,1])*(a[0,0]-a[2,0])+(a[2,0]-a[1,0])*(a[0,1]-a[2,1])
    if abs(D)<1e-9: continue
    b0=((a[1,1]-a[2,1])*(X-a[2,0])+(a[2,0]-a[1,0])*(Y-a[2,1]))/D; b1=((a[2,1]-a[0,1])*(X-a[2,0])+(a[0,0]-a[2,0])*(Y-a[2,1]))/D; b2=1-b0-b1; s=tri[y0:y1+1,x0:x1+1]; ok=(b0>=-1e-4)&(b1>=-1e-4)&(b2>=-1e-4)&(s<0); s[ok]=f; bc[y0:y1+1,x0:x1+1][ok]=np.stack([b0,b1,b2],-1)[ok]
ty,tx=np.nonzero(tri>=0); f=tri[ty,tx]; B=bc[ty,tx][:,:,None]; pos=(VP[I[f]]*B).sum(1); nr=unit((VN[I[f]]*B).sum(1)); ta=(VT[I[f]]*B).sum(1); ta=unit(ta-nr*(ta*nr).sum(1,keepdims=True)); bi=np.cross(nr,ta)*SG[I[f][:,0]][:,None]; print('texels',len(f),round(time.time()-t0),'s')
# ---- find the master's surface under each texel: from a little outside, inwards, ignoring neighbours that kept their own geometry
sc=rs.EmbreeScene(); TriangleMesh(sc,P[T]); kept=np.zeros(len(names),bool); kept[np.unique(K)]=True
same=np.arange(len(names)); ribs=[i for i,x in enumerate(names) if x.startswith(('Extension bay','Strap lug','Ring bolt'))]; group=np.zeros(len(names),bool)
out=np.where(REP[f]==2,.030,.009).astype(np.float64); inn=np.where(REP[f]==2,.012,.012); start=pos+nr*out[:,None]; hit=np.full(len(f),-1,np.int64); todo=np.arange(len(f)); trav=np.zeros(len(f)); S=start.copy(); hu=np.zeros((len(f),2))
for it in range(7):
    r=sc.run(S[todo].astype(np.float32),(-nr[todo]).astype(np.float32),query='INTERSECT',output=1); pr=r['primID']; tf=r['tfar'].astype(np.float64); trav[todo]+=np.where(pr>=0,tf,9); ok=(pr>=0)&(trav[todo]<=(out+inn)[todo]); prc=np.maximum(pr,0)
    kk=O[prc]; good=ok&((kk==K[f[todo]])|~kept[kk])&((r['Ng']*nr[todo]).sum(1)*1>-9)   # own part, or a small part that was baked away
    a=todo[good]; hit[a]=pr[good]; hu[a]=np.c_[r['u'][good],r['v'][good]]
    more=ok&~good; S[todo[more]]=S[todo[more]]-nr[todo[more]]*(tf[more]+2e-5)[:,None]; trav[todo[more]]+=2e-5; todo=todo[more]
    if not len(todo): break
miss=hit<0; print('no master surface under',round(100*miss.mean(),2),'% of texels',round(time.time()-t0),'s')
h=np.maximum(hit,0); bb=np.c_[1-hu.sum(1),hu]; hn=unit((N[h]*bb[:,:,None]).sum(1)); hp=(P[T[h]]*bb[:,:,None]).sum(1); flip=(hn*nr).sum(1)<-.2; hn[flip]*=-1; hn[miss]=nr[miss]; hp[miss]=pos[miss]
ts=np.stack([(hn*ta).sum(1),(hn*bi).sum(1),(hn*nr).sum(1)],-1); ts[:,2]=np.maximum(ts[:,2],.12); ts=unit(ts)
# ---- shade in the corners (ambient occlusion), at half resolution
half=(ty%2==0)&(tx%2==0); a=np.flatnonzero(half); rng=np.random.default_rng(3); acc=np.zeros(len(a)); NR=56
for r in range(NR):
    v=rng.normal(size=(len(a),3)); v/=np.linalg.norm(v,axis=1,keepdims=True); dr=unit(hn[a]+v*.999); t=sc.run((hp[a]+hn[a]*np.where(REP[f[a]]==1,.006,6e-4)[:,None]).astype(np.float32),dr.astype(np.float32),query='DISTANCE'); acc+=np.where((t<=0)|(t>1.2),1,np.clip(t/1.2,0,1)**1.5)
ao=np.full((H//2,W//2),np.nan); ao[ty[a]//2,tx[a]//2]=acc/NR; print('corner shade',round(time.time()-t0),'s')
# ---- the look of each material (from the Blender library): colour, metal, roughness
c=lambda r,g,b,m,ro:(r,g,b,m,ro); LOOK={'Black coating':c(.0127,.0139,.0165,0,.42),'Black coating, weld bands':c(.0144,.0155,.018,0,.36),'Black coating, pipes':c(.0127,.0139,.0165,0,.40),'Black coating over casting':c(.0127,.0139,.0165,0,.42),'Black coating, machined parts':c(.0133,.0144,.0169,0,.38),
 'Dark cast alloy':c(.068,.061,.061,.88,.40),'Inlet neck, dark steel':c(.085,.082,.084,.9,.37),'Port plugs, blackened':c(.024,.023,.024,.35,.37),'Machined steel':c(.50,.49,.485,1,.21),'Blasted steel':c(.395,.387,.38,1,.36),'Dull dark steel':c(.175,.167,.158,1,.37),
 'Extension straps, brighter':c(.50,.46,.407,1,.28),'Exit ring steel':c(.395,.367,.328,1,.36),'Feed pipes, heat-tinted':c(.47,.414,.351,1,.31),'Bolts':c(.39,.372,.342,1,.24),'Cover screws, bright':c(.60,.59,.57,1,.31),'Studs, plated':c(.64,.54,.48,1,.22),'Valve covers':c(.037,.0376,.0382,.25,.42),'Valve cover trays':c(.083,.084,.083,.45,.40),
 'Sealant, off-white':c(.57,.57,.55,0,.55),'Bare steel tube':c(.45,.42,.39,1,.22),'Thin lines, black':c(.0143,.0154,.0175,.15,.33),'Weld beads':c(.16,.15,.14,1,.36),'Bell lip, bare':c(.55,.48,.395,1,.26),'Dark holes':c(.004,.004,.004,0,.8),'Amber sensor window':c(.46,.16,.022,0,.10),
 'Nozzle, inside wall':c(.267,.215,.156,.78,.47),'Nozzle extension, inside wall':c(.311,.292,.264,.86,.45),'Nozzle extension alloy':c(.407,.366,.306,1,.34),'none':c(.0127,.0139,.0165,0,.42)}
tab=np.array([LOOK[m] for m in j['mats']]); mt=M[h].copy(); 
if miss.any():   # nothing found: take the part's main material
    main=np.array([np.bincount(M[O==k]).argmax() if (O==k).any() else 0 for k in range(len(names))]) if miss.sum() else None; mt[miss]=main[K[f[miss]]]
look=tab[mt]
if 'Nozzle extension alloy' in j['mats']:
    e=mt==j['mats'].index('Nozzle extension alloy'); z=pos[:,2]; ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); kk=np.maximum(ss(1.60,1.76,z),1-ss(0,.055,np.abs(z-.34)))*.26; look[e,:3]=look[e,:3]*(1-kk[e,None])+np.array([.44,.348,.233])*kk[e,None]
# ---- write planes, edges bled outwards so nothing shows at seams
def plane(v,sh):
    im=np.zeros((H,W)+sh,np.float32); im[ty,tx]=v; return im
mask=np.zeros((H,W),bool); mask[ty,tx]=True; idx=nd.distance_transform_edt(~mask,return_distances=False,return_indices=True)
bleed=lambda im:im[idx[0],idx[1]]
nxy=bleed(plane(ts[:,:2].astype(np.float32),(2,))); srgb=lambda x:np.where(x<.0031308,x*12.92,1.055*np.maximum(x,1e-9)**(1/2.4)-.055)
alb=bleed(plane(look[:,:3],(3,))); mr=bleed(plane(look[:,3:],(2,)))
m2=~np.isnan(ao); i2=nd.distance_transform_edt(~m2,return_distances=False,return_indices=True); ao=ao[i2[0],i2[1]]; ao=nd.gaussian_filter(ao,.9)
dn=lambda im:(im[0::2,0::2]+im[1::2,0::2]+im[0::2,1::2]+im[1::2,1::2])/4
u8=lambda a:(np.clip(a,0,1)*255+.5).astype(np.uint8)
Image.fromarray(u8(np.concatenate([nxy[...,0],nxy[...,1]],0)*.5+.5)).save(n+'_n.webp',quality=90,method=6)
Image.fromarray(u8(np.concatenate([srgb(dn(alb)),np.stack([ao,dn(mr)[...,1],dn(mr)[...,0]],-1)],0))).save(n+'_m.webp',quality=90,method=6)
np.savez(n+'_app.npz',VP=VP,VN=VN,VT=VT,SG=SG,VU=VU,I=I,REP=REP,K=K,SGC=SGC,ROW=ROW)
import os; print('normals',os.path.getsize(n+'_n.webp')//1024,'KB, materials',os.path.getsize(n+'_m.webp')//1024,'KB |',round(time.time()-t0),'s')
