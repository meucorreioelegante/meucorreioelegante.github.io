const V='ce-1798507967872',A=['./','manifest.webmanifest','icone-192.png'];
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(A)))});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ce-')&&x!==V).map(x=>caches.delete(x))))));
// Sempre tenta a versão nova; sem internet, abre a guardada, mesmo que o endereço tenha ?algo no fim.
addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;const nav=q.mode==='navigate',home=nav&&/\/(index\.html)?$/.test(u.pathname);
e.respondWith(fetch(nav?new Request(u.href,{cache:'no-cache'}):q).then(r=>{const c=r.clone();if(r.ok&&!u.search)e.waitUntil(caches.open(V).then(x=>x.put(q,c)));return r}).catch(async()=>await caches.match(q,{ignoreSearch:true})||home&&await caches.match('./')||Response.error()))});