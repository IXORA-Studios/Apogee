// Draws the IXORA flower's wake for the app's start, picture by picture: four short films (computer and phone, light and dark) and the
// closed bud of each as a still. Needs Chrome, playwright and ffmpeg:
//   node scripts/start-film/render.mjs draw [work folder] [name]     draws the pictures (half as large again as the film, for clean edges)
//   node scripts/start-film/render.mjs pack [work folder] [name]     packs them into public/start
// Films, not live 3D: preparing the 3D programs keeps a graphics chip busy for seconds the first time, and everything on the screen stands still.
// Sizes: one picture point of the film is one point of the screen on a 2560 px wide monitor and on a large phone, so nothing is blown up.
import { createServer } from 'node:http'; import { createRequire } from 'node:module'; import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'; import { execFileSync, execSync } from 'node:child_process'; import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), here = new URL('.', import.meta.url), out = new URL('../../public/start/', here).pathname, [,, what = 'draw', work = tmpdir() + '/start-film', only] = process.argv; mkdirSync(out, { recursive: true });
const FILMS = [['wide-dark', 2560, 1600, 215, 1], ['wide-light', 2560, 1600, 215, 0], ['tall-dark', 1290, 2796, 250, 1], ['tall-light', 1290, 2796, 250, 0]].filter(f => !only || f[0].startsWith(only)), FPS = 60, LEN = 1.5, HIT = .17, OVER = 1.5;
const BT = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];

if (what === 'draw') {
  let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
  const spear = readFileSync(new URL('spear.js', here)), srv = createServer((q, r) => { if (q.url === '/spear.js') { r.setHeader('content-type', 'text/javascript'); r.end(spear); } else { r.setHeader('content-type', 'text/html'); r.end('<body style="margin:0"><div id="b" style="position:absolute"><canvas style="position:absolute"></canvas></div>'); } }).listen(5188);
  const b = await pw.chromium.launch({ channel: 'chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [name, W, H, half, dark] of FILMS) { const dir = `${work}/${name}`; mkdirSync(dir, { recursive: true }); const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: OVER }); await p.goto('http://localhost:5188/');
    await p.evaluate(async ([W, H, half, dark]) => { const { Stage } = await import('/spear.js'), box = document.getElementById('b'); box.style.cssText += `;width:${W}px;height:${H}px`; const st = window.st = new Stage(box.firstChild, { form: 'spear', seed: 1234, lit: 1, W, H, slate: 4096, manual: true, cap: 2e7, views: [{ x: 0, y: 0, w: W, h: H, half, dark }], ready() {} });
      while (!st.life) await new Promise(r => setTimeout(r, 100)); const l = st.life; l.kind = 'short'; l.zoom = .8; cancelAnimationFrame(st.raf); st.alive = false; st.place(performance.now() + 1e4); window.shot = () => { st.R.draw(l.state(), st.views(), 1400); st.cv.style.opacity = 1; return st.cv.toDataURL('image/jpeg', .98); }; }, [W, H, half, dark]);
    const save = async f => { if (!existsSync(f)) writeFileSync(f, Buffer.from((await p.evaluate(() => window.shot())).split(',')[1], 'base64')); };
    await save(`${dir}/bud.jpg`); await p.evaluate(h => { const l = window.st.life; l.play('short'); l.step(h); }, HIT);
    for (let i = 0; i < LEN * FPS; i++) { await save(`${dir}/${String(i).padStart(3, '0')}.jpg`); await p.evaluate(d => window.st.life.step(d), 1 / FPS); }
    console.log(name, new Date().toISOString().slice(11, 19)); await p.close(); }
  await b.close(); srv.close();
}
if (what === 'pack') {
  // H.264 plays everywhere; HEVC is about half the size and is taken where the device can play it (every iPhone, many computers).
  // The light stone is rougher and costs three times as much for the same quality; a little less of it can't be seen (compared by eye at full size)
  for (const [name, W, H, , dark] of FILMS) { const dir = `${work}/${name}`, more = dark ? 0 : 4, V = `scale=${W}:${H}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`, pack = (file, ...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', FPS, '-i', `${dir}/%03d.jpg`, '-vf', V, ...a, ...BT, '-movflags', '+faststart', '-an', out + file].map(String));
    pack(`${name}.mp4`, '-c:v', 'libx264', '-preset', 'slower', '-crf', 22 + more, '-x264-params', 'aq-mode=3:aq-strength=1.2:deblock=-1,-1:keyint=300', '-profile:v', 'high');
    pack(`${name}.hevc.mp4`, '-c:v', 'libx265', '-preset', 'slow', '-crf', 21 + more, '-x265-params', 'log-level=error:keyint=300:aq-mode=3', '-tag:v', 'hvc1');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/bud.jpg`, '-vf', `scale=${W}:${H}:flags=lanczos`, '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', `${out}${name}.webp`]); console.log(name, new Date().toISOString().slice(11, 19)); }
}
