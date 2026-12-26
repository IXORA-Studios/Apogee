# Master engines -> plain arrays: world positions, smooth corner normals, material and part per triangle. Studio parts and numbers are left out.
# python3 dump.py <folder with raptor3_sea_level.blend and raptor3_vacuum.blend>
import bpy, numpy as np, json, re, sys
SKIP = re.compile(r'Backdrop|Plinth|Engine number|lettering|TCA|transport cover|Text|Studio|Stand|foot pad|Rubber pad|Groove side', re.I)
for n in ('sea_level', 'vacuum'):
    bpy.ops.wm.open_mainfile(filepath=f'{sys.argv[1]}/raptor3_{n}.blend', use_scripts=False)
    dg = bpy.context.evaluated_depsgraph_get(); P=[];N=[];T=[];M=[];O=[]; names=[]; mats=[]; skipped=[]; off=0
    for i in dg.object_instances:
        ob = i.object
        if ob.type not in ('MESH','CURVE','FONT','SURFACE'): continue
        nm = ob.original.name
        if SKIP.search(nm) or ob.type=='FONT' or any('pattern' in c.name.lower() for c in ob.original.users_collection): skipped.append(nm); continue
        try: m = ob.to_mesh()
        except Exception: continue
        m.calc_loop_triangles(); nt = len(m.loop_triangles)
        if nt:
            v=np.empty(len(m.vertices)*3,np.float32); m.vertices.foreach_get('co',v); W=np.array(i.matrix_world); v=(v.reshape(-1,3)@W[:3,:3].T+W[:3,3]).astype(np.float32)
            t=np.empty(nt*3,np.int32); m.loop_triangles.foreach_get('vertices',t)
            l=np.empty(nt*3,np.int32); m.loop_triangles.foreach_get('loops',l)
            cn=np.empty(len(m.loops)*3,np.float32); m.corner_normals.foreach_get('vector',cn); R=np.linalg.inv(W[:3,:3]).T; cn=cn.reshape(-1,3)[l]@R.T; cn/=np.maximum(np.linalg.norm(cn,axis=1,keepdims=True),1e-9)
            mi=np.empty(nt,np.int32); m.loop_triangles.foreach_get('material_index',mi)
            slots=[s.material.name if s.material else None for s in ob.original.material_slots] or [None]
            ids=[]
            for s in slots:
                s = s or next((q for q in slots if q), 'none')
                if s not in mats: mats.append(s)
                ids.append(mats.index(s))
            P.append(v);T.append(t.reshape(-1,3)+off);N.append(cn.reshape(-1,3,3).astype(np.float32));M.append(np.array(ids)[np.clip(mi,0,len(ids)-1)]);O.append(np.full(nt,len(names)));names.append(nm);off+=len(v)
        ob.to_mesh_clear()
    P=np.concatenate(P);T=np.concatenate(T).astype(np.uint32);N=np.concatenate(N);M=np.concatenate(M).astype(np.uint8);O=np.concatenate(O).astype(np.int32)
    np.savez(n+'.npz',P=P,T=T,N=N,M=M,O=O); json.dump(dict(names=names,mats=mats),open(n+'.json','w'))
    print(n,len(T),'tris',len(names),'parts',P.min(0),P.max(0)); print(' skipped',sorted(set(skipped))); print(' mats',mats)
    lo=[(P[T[O==k].ravel()][:,2].min(),nm) for k,nm in enumerate(names)]; print(' lowest',sorted(lo)[:8])
