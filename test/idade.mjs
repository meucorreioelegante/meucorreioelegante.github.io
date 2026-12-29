// Conferência de idade com câmera simulada. Uso: CHROME=... node test/idade.mjs pasta-com-videos-y4m
import { chromium } from 'playwright'; import http from 'node:http'; import { readFileSync, existsSync, readdirSync } from 'node:fs'
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png' }
http.createServer((q, s) => { const f = 'docs' + (q.url === '/' ? '/index.html' : q.url.split('?')[0]); if (!existsSync(f)) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(f)) }).listen(8089)
for (const v of readdirSync(process.argv[2]).filter(f => f.endsWith('.y4m'))) {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${process.argv[2]}/${v}`] }), c = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] }), p = await c.newPage(), out = []
  p.on('request', r => { if (r.method() !== 'GET' || !r.url().startsWith('http://127.0.0.1:8089')) out.push(r.url()) }); p.on('pageerror', e => out.push(e.message)); p.on('console', m => m.type() !== 'log' && out.push(m.text()))
  await p.goto('http://127.0.0.1:8089/'); await p.getByRole('button', { name: 'Criar meu perfil' }).click(); await p.getByRole('button', { name: 'Autorizar e abrir a câmera' }).click(); const t = Date.now(), seen = new Set(); let r = 'tempo'
  while (Date.now() - t < 100000) { const x = await p.evaluate(() => document.querySelector('.grande[role=status]')?.textContent ?? document.querySelector('.nota')?.textContent ?? document.querySelector('h1').textContent); if (!seen.has(x)) { seen.add(x); if (seen.size === 2) await p.screenshot({ path: '/tmp/shots/42-camera.png' }) } if (await p.locator('.nota').count() || await p.getByLabel('Como quer ser chamado').count()) { r = await p.locator('.nota').count() ? 'BARROU' : 'PASSOU'; break } await p.waitForTimeout(200) }
  console.log(v, r, Math.round((Date.now() - t) / 1000) + 's', JSON.stringify([...seen]).slice(0, 420), out.filter(x => !x.startsWith('blob:') && !/WebGL|GPU|GL Driver/.test(x))); await b.close()
}
process.exit(0)
