// Gera docs/ (para publicar) e correio-elegante.html (arquivo único).
import { build } from 'esbuild'
import { readFileSync as r, writeFileSync as w, mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('docs', { recursive: true })
for (const f of ['icone-192.png', 'icone-512.png', 'previa.png']) copyFileSync(f, 'docs/' + f)
const bundle = async f => (await build({ entryPoints: [f], bundle: true, minify: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false })).outputFiles[0].text.replace(/<\/script/g, '<\\/script')
const SITE = 'https://meucorreioelegante.github.io/', SOBRE = 'Você manda um bilhete. A pessoa só descobre se também mandar um para você. Grátis, sem anúncio, de código aberto. Para maiores de 18 anos.'
const js = await bundle('src/app.js')
// Conferência de idade: arquivo à parte, carregado só quando precisa.
w('docs/idade.js', (await build({ entryPoints: ['src/idade.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', platform: 'browser', external: ['fs', 'crypto', 'util', 'os', 'worker_threads', 'path', 'node-fetch', 'string_decoder'], write: false, logLevel: 'error' })).outputFiles[0].text)
mkdirSync('docs/modelo', { recursive: true })
for (const m of ['tiny_face_detector', 'face_landmark_68_tiny', 'age_gender']) for (const e of ['_model-weights_manifest.json', '_model.bin']) copyFileSync('node_modules/@vladmandic/face-api/model/' + m + e, 'docs/modelo/' + m + e)
copyFileSync('node_modules/@vladmandic/face-api/LICENSE', 'docs/modelo/LICENSE-face-api.txt')
const font = (n, f, wt) => `@font-face{font-family:${n};font-weight:${wt};font-display:swap;src:url(data:font/woff2;base64,${r('node_modules/' + f).toString('base64')}) format("woff2")}`
const css = font('Caprasimo', '@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2', '400') + font('Figtree', '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', '300 900') + r('src/style.css', 'utf8')
// connect-src: o app só pode falar com mensageiros (wss). Nada de rastreadores.
const csp = "default-src 'none';script-src 'self' 'unsafe-inline';style-src 'unsafe-inline';img-src 'self' data: blob:;font-src data:;connect-src 'self' wss: ws://127.0.0.1:*;manifest-src 'self';worker-src 'self';base-uri 'none';form-action 'none'"
const html = (head, code = js, title = 'Correio Elegante') => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#eef2fb"><title>${title}</title>${head}<style>${css}</style></head><body><div id="app"></div><script>${code}</script></body></html>`
w('correio-elegante.html', html(''))
// Só a demonstração, para abrir por link em qualquer celular (sem rede e sem cadastro).
w('demonstracao.html', html('<meta name="claude:search" content="Demonstração em português de um app de encontros gratuito e descentralizado, chamado Correio Elegante. A pessoa vê perfis inventados em cartões coloridos no formato de bandeirinha, manda bilhetes, conversa, convida para sair e conta como foi o encontro. Um protótipo clicável de app de namoro.">', 'self.SO_DEMO=true;' + js).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace(',viewport-fit=cover', ''))
w('docs/index.html', html(`<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icone-192.png"><link rel="apple-touch-icon" href="icone-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Correio"><meta name="description" content="${SOBRE}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:url" content="${SITE}"><meta property="og:title" content="Correio Elegante: encontros de graça"><meta property="og:description" content="${SOBRE}"><meta property="og:image" content="${SITE}previa.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${SITE}">`))
// Contagem pública de perfis: só números, sem abrir nenhum.
const { groupKey, profileFilter, NET, POW_BITS } = await import('./src/core.js'), { RELAYS } = await import('./src/net.js')
w('docs/contador.html', r('src/contador.html', 'utf8').replace('/*RELAYS*/[]', JSON.stringify(RELAYS)).replace("/*TAG*/''", JSON.stringify(profileFilter(groupKey(NET))['#t'][0])).replace('/*BITS*/14', String(POW_BITS)))
w('docs/.nojekyll', '')
w('docs/manifest.webmanifest', JSON.stringify({ name: 'Correio Elegante', short_name: 'Correio', lang: 'pt-BR', id: './', categories: ['social', 'lifestyle'], description: SOBRE, start_url: './', scope: './', display: 'standalone', background_color: '#eef2fb', theme_color: '#eef2fb', icons: [192, 512].map(s => ({ src: `icone-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' })) }))
w('docs/sw.js', `const V='ce-${Date.now()}',A=['./','manifest.webmanifest','icone-192.png'];
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(A)))});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ce-')&&x!==V).map(x=>caches.delete(x))))));
// Sempre tenta a versão nova; sem internet, abre a guardada, mesmo que o endereço tenha ?algo no fim.
addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;const nav=q.mode==='navigate',home=nav&&/\\/(index\\.html)?$/.test(u.pathname);
e.respondWith(fetch(nav?new Request(u.href,{cache:'no-cache'}):q).then(r=>{const c=r.clone();if(r.ok&&!u.search)e.waitUntil(caches.open(V).then(x=>x.put(q,c)));return r}).catch(async()=>await caches.match(q,{ignoreSearch:true})||home&&await caches.match('./')||Response.error()))});`)
console.log('ok', Math.round(html('').length / 1024) + ' KB')
