// node render.mjs --stills 0.3 2 5 9       -> stills/*.png and stills/sheet.png
// node render.mjs --atlas                  -> stills/atlas.png (font check)
// node render.mjs out.mp4 [--workers 3]    -> silent video
// node render.mjs --serve                  -> live preview at http://localhost:8123
import fs from 'fs'; import path from 'path'; import http from 'http'; import { spawn, execFileSync } from 'child_process'; import { createRequire } from 'module';
const root = path.dirname(new URL(import.meta.url).pathname), args = process.argv.slice(2), mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const p = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(args[0] === '--serve' ? 8123 : 0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
if (args[0] === '--serve') { console.log(url); await new Promise(() => {}); }
const { chromium } = createRequire(import.meta.url)('playwright');
async function open() {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
  p.on('pageerror', e => { console.error('PAGE ERROR', e.message); process.exit(1); }); p.on('console', m => m.type() === 'error' && console.error('console:', m.text()));
  await p.goto(url + '?render'); await p.waitForFunction('window.READY===true', null, { timeout: 180000 });
  return { b, p, grab: async (f, type = 'image/jpeg') => Buffer.from((await p.evaluate(([f, t]) => { render(f); return document.getElementById('out').toDataURL(t, .97); }, [f, type])).split(',')[1], 'base64') };
}
if (args[0] === '--atlas') {                         // every phrase as drawn: check for empty boxes and wrong glyphs
  const s = await open(); fs.mkdirSync('stills', { recursive: true });
  fs.writeFileSync('stills/atlas.png', Buffer.from((await s.p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1600; const x = c.getContext('2d'); x.fillRect(0, 0, 1600, 1600); x.drawImage(ATLAS, 0, 0, 1600, 1600); return c.toDataURL(); })).split(',')[1], 'base64')); await s.b.close(); console.log('stills/atlas.png');
} else if (args[0] === '--stills') {
  fs.mkdirSync('stills', { recursive: true }); const s = await open(), fps = await s.p.evaluate('FPS'), files = [];
  for (const t of args.slice(1)) { const o = `stills/s_${t}.png`, t0 = Date.now(); fs.writeFileSync(o, await s.grab(Math.round(t * fps), 'image/png')); files.push(o); console.log(o, Date.now() - t0, 'ms'); }
  await s.b.close();
  if (files.length > 1) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}]scale=480:-2[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + `hstack=${files.length}`, 'stills/sheet.png']);
} else {
  const out = args[0] || 'out.mp4', n = +(args[args.indexOf('--workers') + 1] || 0) || 3, tmp = fs.mkdtempSync('parts-');
  let done = 0; const t0 = Date.now();
  const parts = await Promise.all(Array.from({ length: n }, async (_, k) => {
    const s = await open(), { nf, fps } = await s.p.evaluate(() => ({ nf: NF, fps: FPS })), a = Math.round(nf * k / n), b = Math.round(nf * (k + 1) / n), file = path.resolve(tmp, `${k}.mp4`);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '14', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = a; f < b; f++) { if (!ff.stdin.write(await s.grab(f))) await new Promise(r => ff.stdin.once('drain', r)); if (++done % 30 === 0) console.log(`${done}/${nf} frames, ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
    ff.stdin.end(); await new Promise((r, j) => ff.on('close', c => c ? j(Error('ffmpeg ' + c)) : r())); await s.b.close(); return file; }));
  fs.writeFileSync(`${tmp}/l.txt`, parts.map(p => `file '${p}'`).join('\n')); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${tmp}/l.txt`, '-c', 'copy', out]); fs.rmSync(tmp, { recursive: true }); console.log('wrote', out);
}
srv.close();
