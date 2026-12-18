#!/usr/bin/env python3
"""Cut Starship and Super Heavy out of the Starbase model (the free CGTrader "Rocket" model, royalty-free licence)
and add them to public/models/starbase.bin / starbase.json as two more parts, `booster` and `ship`.

    python3 scripts/build-stack.py path/to/Rocket.glb

The model stands the stack on the launch mount beside the tower. This takes every piece within 8.6 m of the mount's
axis above the mount, leaves out what belongs to the tower (quick-disconnect arms, brackets), and cuts at the
hot-staging ring (79.4 m in the model): below is the booster, above the ship. A piece that crosses the cut (a hull
ring) is kept twice, each copy squashed to its side of the cut.

Each part gets its own frame: metres, +Y up the vehicle, origin on its axis at its base (the booster's at the top of
the mount it stands on). The model's booster is short (52 m against Super Heavy's 71 m) while its diameter is right,
so its plain barrel (between the aft skirt and the grid fins) is stretched to make the booster 71 m tall; the ship
(51.7 m) is kept as modelled. The model has no engines; the close view draws those itself.
"""
import json, struct, sys, collections
import numpy as np

SCALE = 0.616            # model units to metres (the tower's scale, as for the other Starbase parts)
AXIS_Z = 25.5            # the mount's axis, in model units
MOUNT_TOP = 27.6         # metres: the booster's base
CUT = 79.4               # metres: the hot-staging ring's top, where the ship sits
B_LO, B_HI = 9.0, 47.5
B_LEN = CUT - MOUNT_TOP              # booster frame: as modelled (no stretch)

def load(path):
    f = open(path, 'rb').read(); L = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20 + L]); b0 = 20 + L + 8
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        x = np.frombuffer(f, dtype=dt, count=a['count'] * n, offset=b0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0))
        return x.reshape(-1, n) if n > 1 else x
    p = j['meshes'][0]['primitives'][0]; A = p['attributes']
    return acc(A['POSITION']).astype(np.float64), acc(A['NORMAL']).astype(np.float64), acc(A['TEXCOORD_0']).astype(np.float64), acc(p['indices']).astype(np.int64).reshape(-1, 3)

def components(n, T):
    par = np.arange(n)
    def find(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for a, b, c in T:
        ra = find(a); par[find(b)] = ra; par[find(c)] = ra
    g = collections.defaultdict(list)
    for i in range(n): g[find(i)].append(i)
    return [np.array(v) for v in g.values()]

def main(path):
    P, N, UV, T = load(path)
    P = P * SCALE; P[:, 2] -= AXIS_Z * SCALE
    keep = []
    for c in components(len(P), T):
        q = P[c]; r = np.hypot(q[:, 0], q[:, 2]).max(); y0, y1 = q[:, 1].min(), q[:, 1].max()
        if r > 11 or y0 < 28.3: continue                          # the tower, the mount, the ground
        if r > 8.6: continue                                        # arms and brackets reaching in from the tower
        if y0 < 32 and r > 6.5: continue                            # bits of the mount's clamps
        if y0 >= 105 and r > 6.6: continue                          # the ship's quick-disconnect arm
        if 70 <= y0 and y1 < 77.6 and r > 5.6: continue             # the booster's quick-disconnect arm
        if y1 < 70 and r > 4.75: continue                           # the rungs of spokes up the booster's side (not on the real vehicle)
        keep.append(c)
    tri_of = collections.defaultdict(list)
    sel = np.zeros(len(P), bool)
    for c in keep: sel[c] = True
    T = T[sel[T].all(1)]
    comp_id = np.full(len(P), -1)
    for k, c in enumerate(keep): comp_id[c] = k
    parts = {'booster': [], 'ship': []}
    for k, c in enumerate(keep):
        y0, y1 = P[c, 1].min(), P[c, 1].max()
        if y1 <= CUT + .05: parts['booster'].append((c, None))
        elif y0 >= CUT - .05: parts['ship'].append((c, None))
        else: parts['booster'].append((c, 'lo')); parts['ship'].append((c, 'hi'))
    out = {}
    for name, items in parts.items():
        idx = np.concatenate([c for c, _ in items]); remap = {int(v): i for i, v in enumerate(idx)}
        q = P[idx].copy(); clamp = np.concatenate([np.full(len(c), {None: 0, 'lo': 1, 'hi': 2}[m]) for c, m in items])
        q[clamp == 1, 1] = np.minimum(q[clamp == 1, 1], CUT); q[clamp == 2, 1] = np.maximum(q[clamp == 2, 1], CUT)
        tris = T[np.isin(T, idx).all(1)]
        I = np.vectorize(remap.get)(tris).astype(np.uint32)
        if name == 'booster':
            y = q[:, 1] - MOUNT_TOP; top = CUT - MOUNT_TOP; k = (B_LEN - (top - B_HI) - B_LO) / (B_HI - B_LO)
            q[:, 1] = np.where(y < B_LO, y, np.where(y < B_HI, B_LO + (y - B_LO) * k, B_LO + (B_HI - B_LO) * k + (y - B_HI)))
        else:
            q[:, 1] -= CUT
        out[name] = (q.astype(np.float32), N[idx], UV[idx], I)
        print(name, len(q), 'verts', len(I), 'tris', 'y', q[:, 1].min().round(2), '..', q[:, 1].max().round(2))
    # append to the Starbase bundle
    meta = json.load(open('public/models/starbase.json')); blob = bytearray(open('public/models/starbase.bin', 'rb').read())
    for k in ('booster', 'ship'): meta.pop(k, None)
    end = max(e['off'] + e['nv'] * 12 + ((e['nv'] * 3 + 3) & ~3) + e['nv'] * 4 + e['ni'] * 4 for e in meta.values())
    blob = blob[:end]
    for name, (q, n, uv, I) in out.items():
        off = len(blob)
        nn = np.clip(np.round(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9) * 127), -127, 127).astype(np.int8)
        t = np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16)
        blob += q.tobytes(); b = nn.tobytes(); blob += b + b'\0' * (((len(b) + 3) & ~3) - len(b))
        b = t.tobytes(); blob += b + b'\0' * (((len(b) + 3) & ~3) - len(b)); blob += I.reshape(-1).tobytes()
        meta[name] = {'nv': int(len(q)), 'ni': int(I.size), 'off': off, 'min': [round(float(x), 2) for x in q.min(0)], 'max': [round(float(x), 2) for x in q.max(0)]}
    open('public/models/starbase.bin', 'wb').write(bytes(blob)); json.dump(meta, open('public/models/starbase.json', 'w'))
    print('starbase.bin', len(blob), 'bytes')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'Rocket.glb')
