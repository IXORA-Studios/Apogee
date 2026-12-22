// reads parts (positions, indices, tolerance) and simplifies each to its own error limit
import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'fs'; await S.ready;
const [,, f, out] = process.argv, V = new Float32Array(new Uint8Array(fs.readFileSync(f + '.sv')).buffer), I = new Uint32Array(new Uint8Array(fs.readFileSync(f + '.si')).buffer), R = JSON.parse(fs.readFileSync(f + '.sj')), res = [], ends = [];
for (const [vo, vn, io, n, mm] of R) { const v = V.slice(vo * 3, (vo + vn) * 3), t = I.slice(io * 3, (io + n) * 3); const [r] = S.simplify(t, v, 3, 0, mm / 1000, ['ErrorAbsolute']); for (const x of r) res.push(x + vo); ends.push(res.length / 3); }
fs.writeFileSync(out + '.so', Buffer.from(new Uint32Array(res).buffer)); fs.writeFileSync(out + '.se', JSON.stringify(ends));
