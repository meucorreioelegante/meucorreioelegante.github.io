// Dois celulares simulados, dois mensageiros locais, um deles caindo no meio.
import { chromium } from 'playwright'; import http from 'node:http'; import { readFileSync, mkdirSync, existsSync } from 'node:fs'; import assert from 'node:assert/strict'
import { relay } from './relay.mjs'
mkdirSync('/tmp/shots', { recursive: true })
const r1 = relay(7001), r2 = relay(7002)
const types = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/json' }
const srv = http.createServer((q, s) => { const f = 'docs' + (q.url === '/' ? '/index.html' : q.url.split('?')[0]); if (!existsSync(f)) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': types[f.split('.').pop()] }).end(readFileSync(f)) }).listen(8088, '127.0.0.1')
const br = await chromium.launch({ executablePath: process.env.CHROME })
const errs = []
async function phone(n, url = 'http://127.0.0.1:8088/', adult = 1) {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }), p = await c.newPage()
  p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(n + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(n + ': ' + m.text()))
  await p.addInitScript(adult => { const k = 'correio-elegante'; if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ adult, relays: ['ws://127.0.0.1:7001', 'ws://127.0.0.1:7002'] })) }, adult)
  await p.goto(url); return p
}
const B = (p, t) => p.getByRole('button', { name: t, exact: true })
const shot = (p, n) => p.screenshot({ path: `/tmp/shots/${n}.png` })
const wide = async (p, n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'estoura a largura: ' + n)
async function signup(p, name, sou, quero, phrase, gps) {
  await B(p, 'Criar meu perfil').click()
  await p.getByLabel('Como quer ser chamado').fill(name); { const o = await p.locator('select').evaluateAll(L => L.slice(0, 3).map(s => Math.min(...[...s.options].map(x => +x.value).filter(Boolean)))); assert.ok(o.every(n => n >= 18), 'idade abaixo de 18: ' + o) }
  await B(p, sou).first().click(); await B(p, quero).last().click(); if (gps) { await B(p, 'Usar minha localização').click(); await p.getByText('Localização usada').waitFor() } else await p.getByLabel('Ou escolha a cidade').selectOption({ label: 'Rio de Janeiro' })
  assert.equal(await B(p, 'Pode me escrever primeiro').count(), name === 'Ana' ? 1 : 0)
  await B(p, 'Continuar').click(); await p.getByText('Escolha sua idade').waitFor()
  await p.getByLabel('Idade', { exact: true }).selectOption('34'); if (name === 'Ana') await shot(p, '2-sobre'); await wide(p, 'sobre'); await B(p, 'Continuar').click()
  for (let i = 0; i < 5; i++) { const g = p.locator('.chips'); await g.first().locator('button').first().click(); if (i < 3) await g.last().locator('button').first().click(); if (!i && name === 'Ana') await shot(p, '3-pergunta'); await B(p, 'Continuar').click() }
  await p.getByLabel('Um domingo bom tem…').fill(phrase); if (name === 'Ana') { await p.locator('input[type=file]').setInputFiles(['docs/icone-192.png', 'test/foto2.jpg', 'test/foto3.jpg']); await p.getByText('Pôr em 1º').nth(1).waitFor(); await p.getByText('Pôr em 1º').nth(1).click(); await p.screenshot({ path: '/tmp/shots/30-fotos.png', fullPage: true }) } await B(p, 'Continuar').click()
  if (name === 'Ana') await shot(p, '4-publico'); await p.getByRole('checkbox').check(); await B(p, 'Publicar perfil').click()
  await p.getByRole('heading', { name: 'Casamenteira' }).waitFor()
  for (let i = 0; i < 4; i++) { if (i === 3) await p.getByRole('checkbox').check(); await p.locator('#msgs .chips button').first().click() }
  if (name === 'Ana') await shot(p, '12-entrevista'); await wide(p, 'entrevista')
  await B(p, 'Parar por aqui').click(); await p.getByRole('heading', { name: 'Hoje' }).waitFor()
}
const a = await phone('Ana'), z = await phone('Ze')
await shot(a, '1-capa')
await signup(a, 'Ana', 'Mulher', 'Homem', 'sol e <img src=x onerror=alert(1)>'); await a.getByText('Ainda não há ninguém').waitFor()
// divulgar é opcional: o link é só o endereço do app
await a.locator('#nav button').nth(2).click(); assert.equal(await B(a, 'Divulgar o app').count(), 1); await a.locator('#nav button').nth(0).click()
// sem ter passado pela conferência de idade não se chega ao cadastro
{ const f = await phone('menor', undefined, 0); await B(f, 'Criar meu perfil').click(); await f.getByRole('heading', { name: 'Só para maiores de 18 anos' }).waitFor(); assert.equal(await f.getByLabel('Como quer ser chamado').count(), 0); await shot(f, '40-idade'); await wide(f, 'idade'); await f.context().close() }
// raio: quem está em Petrópolis (~44 km) não vê Ana em 25 km, vê em 50 km; ao se mudar, o perfil acompanha
{ const c = await phone('Caio'); await c.context().grantPermissions(['geolocation']); await c.context().setGeolocation({ latitude: -22.5112, longitude: -43.1779 }); 
  await signup(c, 'Caio', 'Homem', 'Mulher', 'serra', true); await c.getByText('Ainda não há ninguém').waitFor(); await B(c, 'Procurar até 50 km').click(); await c.getByRole('heading', { name: 'Ana, 34' }).waitFor(); await c.getByText('a uns 45 km').waitFor()
  const S0 = await c.evaluate(() => JSON.parse(localStorage['correio-elegante']).geo); assert.notDeepEqual(S0, [-22.5112, -43.1779])
  await c.context().setGeolocation({ latitude: -22.97, longitude: -43.19 }); await c.evaluate(() => { const k = 'correio-elegante', s = JSON.parse(localStorage[k]); s.gpsAt = 0; localStorage[k] = JSON.stringify(s) }); await c.reload(); await c.getByText(/a uns \d km|a menos de 5 km/).waitFor(); await shot(c, '42-distancia')
  await c.locator('#nav button').nth(2).click(); await B(c, 'Apagar meu perfil').click(); await B(c, 'Apagar').click(); await B(c, 'Criar meu perfil').waitFor(); await c.context().close() }   // com o app de Caio fechado, Ana e Zé seguem visíveis um para o outro
await signup(z, 'Zé', 'Homem', 'Mulher', 'feijoada'); await z.getByRole('heading', { name: 'Ana, 34' }).waitFor()
await z.locator('.galeria img').nth(2).waitFor(); assert.equal(await z.locator('.galeria img').count(), 3); assert.ok(!/^0/.test((await z.locator('main').innerText()).trim())); assert.equal(await z.locator('.bilhete blockquote img').count(), 0); await z.waitForTimeout(300); await shot(z, '31-galeria')
assert.ok(!(await z.locator('.bilhete').textContent()).includes('Só a IA'))
await B(z, 'Mandar bilhete').click(); await z.getByText('Bilhete enviado').waitFor()
await B(a, 'Procurar de novo').click(); await a.getByRole('heading', { name: 'Zé, 34' }).waitFor()
r1.close()                                        // um mensageiro cai
await B(a, 'Mandar bilhete').click()
await a.getByText('Zé também mandou').waitFor(); await z.getByText('Ana também mandou').waitFor(); await a.waitForTimeout(300); await shot(a, '5-par')
await B(a, 'Abrir conversa').click(); await B(z, 'Abrir conversa').click()
assert.equal(await z.locator('.chat form').count(), 0); await z.getByText('Ana começa a conversa').waitFor(); await shot(z, '18-espera')   // entre mulher e homem, ela começa
// o celular dele está com uma versão antiga do perfil dela e deixa escrever: ela é avisada e decide
await z.evaluate(() => { const k = 'correio-elegante', s = JSON.parse(localStorage[k]); Object.values(s.talks)[0].lead = 'ambos'; localStorage[k] = JSON.stringify(s) }); await z.reload(); await z.locator('#nav button').nth(1).click(); await z.locator('.lista button').click()
await z.getByLabel('Mensagem').fill('Cheguei antes'); await B(z, 'Enviar').click(); await a.getByText('Zé já escreveu').waitFor(); assert.equal(await a.getByText('Cheguei antes').count(), 0); await B(a, 'Ler agora').click(); await a.locator('.ela', { hasText: 'Cheguei antes' }).waitFor()
for (const [f, t, x] of [[a, z, 'Oi Zé!'], [z, a, 'Oi Ana, tudo bem?'], [a, z, 'Tudo! E a feijoada?'], [z, a, 'Sábado tem.']]) { await f.getByLabel('Mensagem').fill(x); await B(f, 'Enviar').click(); await t.locator('.ela', { hasText: x }).waitFor() }
await a.locator('input[type=file]').setInputFiles('docs/icone-512.png'); await z.getByText('mandou uma foto').waitFor(); assert.equal(await z.locator('.ela img').count(), 0); await B(z, 'Ver foto').click(); await z.locator('.ela img').waitFor()
await z.reload(); await B(z, /^Conversas/).click().catch(() => z.locator('#nav button').nth(1).click()); await z.locator('.lista button').click(); assert.equal(await z.locator('.msg').count(), 6)
// ele propõe dia, hora e lugar; ela pede outro lugar, depois aceita
const invite = async (p, place) => { await B(p, 'Opções').click(); await B(p, 'Convidar para sair').last().click(); await p.getByLabel('Onde').fill(place); await p.waitForTimeout(250); await shot(p, '6-encontro'); await B(p, 'Enviar convite').click() }
await invite(z, 'Bar do Zé, Lapa'); await a.getByText('Bar do Zé, Lapa').waitFor(); await a.waitForTimeout(200); await shot(a, '26-convite'); await B(a, 'Topo, mas em outro lugar').click(); await z.getByText('prefiro outro lugar').waitFor()
await invite(z, 'Confeitaria Topa, Centro'); await a.getByText('Confeitaria Topa').waitFor(); await B(a, 'Aceitar').click(); await a.getByText('Encontro combinado').waitFor(); await B(a, 'Agora não').click(); await z.getByText('Combinado!').waitFor()
assert.ok(await z.evaluate(() => Object.values(JSON.parse(localStorage['correio-elegante']).talks)[0].meet) > Date.now())
// depois de um não, ele espera
await invite(z, 'Cinema, Botafogo'); await a.getByText('Cinema, Botafogo').waitFor(); await B(a, 'Desta vez não').click(); await z.locator('.ela', { hasText: 'Desta vez não.' }).waitFor(); await B(z, 'Opções').click(); await B(z, 'Convidar para sair').last().click(); await z.getByText('Daqui a uma semana').waitFor(); await B(z, 'Entendi').click()
await shot(z, '7-conversa')
const raw = JSON.stringify([...r2.db.values()]); for (const s of ['Oi Zé!', 'feijoada?', 'Topa', 'feijoada', '"Ana', 'image/jpeg', 'Rio de Janeiro']) assert.ok(!raw.includes(s)); 
// cópia de segurança
await B(a, 'Voltar').click(); await a.locator('#nav button').nth(2).click(); await shot(a, '8-perfil'); await B(a, 'Guardar cópia').click(); await a.getByLabel('Senha (10').fill('senha-bem-longa')
const [dl] = await Promise.all([a.waitForEvent('download'), B(a, 'Baixar arquivo').click()]); await dl.saveAs('/tmp/copia.json')
const n = await phone('Novo'); await B(n, 'Já tenho uma cópia do meu perfil').click(); await n.getByLabel('Arquivo da cópia').setInputFiles('/tmp/copia.json'); await n.getByLabel('Senha').fill('senha-bem-longa'); await B(n, 'Recuperar').click()
await n.locator('#nav button').nth(1).click(); await n.locator('.lista button', { hasText: 'Zé' }).click(); await n.locator('.eu', { hasText: 'Oi Zé!' }).waitFor()
// o encontro só conta com os dois; um lado sozinho não trava ninguém
const claim = async p => { await B(p, 'Opções').click(); await B(p, 'A gente se encontrou').click(); await B(p, 'Sim, nos encontramos').click() }
const st = p => p.evaluate(() => JSON.parse(localStorage['correio-elegante'])), due = async p => Object.keys((await st(p)).due).length
await a.locator('#nav button').nth(1).click(); await a.locator('.lista button').click()
await claim(z); await a.getByText('Foi isso mesmo?').waitFor(); assert.equal(await due(z) + await due(a), 0); await shot(a, '19-confirma')
await B(a, 'Não').click(); await z.getByText('Nada muda para você').waitFor(); assert.equal(await due(z) + await due(a), 0)
await claim(z); await a.getByText('Foi isso mesmo?').waitFor(); await B(a, 'Sim, confirmo').click(); await a.getByText('Como foi com Zé?').waitFor(); assert.equal(await due(a), 1)
await z.getByText('Encontro confirmado pelos dois').waitFor(); assert.equal(await due(z), 1)
await B(z, 'Voltar').click(); await z.locator('#nav button').nth(0).click(); await z.getByRole('heading', { name: 'Como foi com Ana?' }).waitFor(); await shot(z, '20-obrigatorio'); await B(z, 'Contar como foi').click()
const C1 = (p, i, t) => p.locator('dialog .chips').nth(i).getByText(t, { exact: true }).click()
await C1(z, 0, 'Sim'); await C1(z, 1, 'Quero'); await C1(z, 2, 'Sim'); await C1(z, 3, 'Na rua'); await z.waitForTimeout(300); await shot(z, '15-retorno'); await B(z, 'Guardar').click()
assert.equal(await due(z), 0); assert.equal(await due(a), 1)                       // quem respondeu já está livre
await a.waitForTimeout(500); { const s = await st(a), l = Object.values(s.looks)[0]; assert.equal(l.ritmo.v, 2) }
await B(a, 'Prefiro não falar sobre isso').click(); assert.equal(await due(a), 0)
{ const s = await st(z); assert.deepEqual(Object.values(s.log).map(r => r.y), [[1, 1, 1]]); assert.ok(!JSON.stringify(await st(a)).includes('"y":[1,1,1]')) }
await z.locator('#nav button').nth(1).click(); await z.locator('.lista button').click()
// encerrar
await B(z, 'Opções').click(); await B(z, 'Encerrar com gentileza').click(); await z.getByText('Conversa encerrada').waitFor(); await a.waitForTimeout(500); await a.locator('#nav button').nth(1).click(); assert.equal(await a.locator('.lista button').count(), 0)
await a.locator('#nav button').nth(2).click(); await B(a, 'Apagar meu perfil').click(); await B(a, 'Apagar').click(); await B(a, 'Criar meu perfil').waitFor();
// denúncia até a retirada do selo
// quem usava a versão aberta antiga tem aquele perfil recolhido
{ const o = await phone('antigo'); const id = await o.evaluate(() => { const s = JSON.parse(localStorage['correio-elegante']); s.sk = '7'.repeat(64); s.pub = 1; s.geo = [-22.9, -43.2]; s.me = { name: 'Velho', age: 30, gender: 'h', seek: ['m'], range: [18, 60], city: '', answers: {}, prompts: { domingo: 'x' } }; localStorage['correio-elegante'] = JSON.stringify(s) }); await o.reload(); await o.waitForTimeout(1500)
  await o.context().close()
  assert.ok([...r2.db.values()].some(e => e.content === '' && e.tags.some(t => t[0] === 'd' && t[1] === 'correio-elegante-v1'))) }
// quem veio da rede por convite: perfil antigo recolhido, publicado de novo na rede aberta, sem perder nada
{ const o = await phone('convite'), { groupKey, blankEvent, isBlank, NET } = await import('../src/core.js'), geo = [-22.9, -43.2], sk = new Uint8Array(32).fill(9), old = 'JJJJ-KKKK-LLLL-MMMM'
  await o.evaluate(([geo, sk, group]) => { const s = JSON.parse(localStorage['correio-elegante']); Object.assign(s, { sk, group, geo, km: 25, pub: 1, picPub: { n: 2 }, me: { name: 'Vindo', age: 30, gender: 'm', seek: ['h'], range: [18, 60], city: 'Rio', answers: {}, prompts: { domingo: 'x' } } }); localStorage['correio-elegante'] = JSON.stringify(s) }, [geo, '09'.repeat(32), old])
  await o.reload(); await o.waitForTimeout(3500); const pub = blankEvent(sk, groupKey(old), geo).pubkey, mine = [...r2.db.values()].filter(e => e.pubkey === pub)
  assert.ok(mine.some(e => isBlank(e, groupKey(old))), 'perfil antigo não recolhido'); assert.ok(mine.some(e => e.content.length > 100), 'não publicou na rede aberta'); assert.equal(await o.evaluate(() => JSON.parse(localStorage['correio-elegante']).group), NET); await o.context().close() }
// demonstração
const d = await phone('demo'); await B(d, 'Ver demonstração').click(); await d.getByText('1 de 7').waitFor(); await wide(d, 'demo'); await d.screenshot({ path: '/tmp/shots/9-hoje.png', fullPage: true })
for (let i = 0; i < 7; i++) { await B(d, 'Mandar bilhete').click(); await d.waitForTimeout(250); const x = B(d, 'Depois'); if (await x.count()) await x.click(); if (await B(d, 'Ver conversas').count()) { await d.keyboard.press('Escape'); break } }
// ela muda a escolha editando o perfil
{ const w = await phone('w'); await B(w, 'Criar meu perfil').click(); await B(w, 'Mulher').first().click(); await B(w, 'Homem').last().click(); assert.equal(await B(w, 'Eu começo').getAttribute('aria-pressed'), 'true'); await B(w, 'Pode me escrever primeiro').click(); assert.equal(await B(w, 'Eu começo').getAttribute('aria-pressed'), 'false'); await w.screenshot({ path: '/tmp/shots/27-escolha.png', fullPage: true }); await wide(w, 'escolha') }
await d.locator('#nav button').nth(1).click(); await shot(d, '10-conversas')
const names = await d.locator('.lista strong').allTextContents(); assert.ok(names.length >= 4)
for (const n of names.slice(0, 3)) {
  await d.locator('#nav button').nth(1).click(); await d.locator('.lista button', { hasText: n }).click(); await d.locator('.chat form').waitFor(); await d.getByLabel('Mensagem').fill('Oi!'); await B(d, 'Enviar').click(); await d.locator('.ela').first().waitFor()
  await claim(d); await d.getByText('Encontro confirmado pelos dois').waitFor(); await B(d, 'Contar como foi o encontro').click(); await C1(d, 0, 'Sim'); await C1(d, 1, 'Não'); await C1(d, 3, 'Em casa'); await B(d, 'Guardar').click(); await d.waitForTimeout(1300); await B(d, 'Voltar').click()
}
await d.locator('#nav button').nth(2).click(); await B(d, 'Três olhares sobre você').click(); await d.getByText('Mais percebido, entre 3 pessoas').first().waitFor(); await wide(d, 'olhares'); await d.screenshot({ path: '/tmp/shots/21-olhares.png', fullPage: true }); await B(d, 'Faz sentido, atualizar').first().click(); await d.getByText('Resposta atualizada').waitFor()
// quarto encontro, muito melhor que os outros: a IA pergunta o porquê
await d.locator('#nav button').nth(1).click(); await d.locator('.lista button', { hasText: names[3] }).click(); await d.locator('.chat form').waitFor(); await claim(d); await B(d, 'Contar como foi o encontro').click(); await C1(d, 0, 'Sim'); await C1(d, 1, 'Quero'); await B(d, 'Guardar').click()
await d.getByText('Este foi bem melhor').waitFor(); await d.waitForTimeout(300); await shot(d, '22-surpresa'); await B(d, 'A pessoa era diferente de quem costumo conhecer').click(); await d.waitForTimeout(300); if (await B(d, 'Entendi').count()) { await shot(d, '23-pista'); await B(d, 'Entendi').click() }
await B(d, 'Opções').click(); await B(d, 'Encontramos alguém').click(); await B(d, 'Propor pausa a dois').click(); await d.getByText('Aceito: perfis pausados').waitFor(); await B(d, 'Voltar').click(); await d.locator('#nav button').nth(0).click(); await d.getByText('Os perfis estão pausados').waitFor(); await shot(d, '24-pausa'); await B(d, 'Voltar a procurar').click(); await d.getByText('Seu perfil voltou').waitFor()
await d.locator('#nav button').nth(1).click(); await d.locator('.lista button').first().click(); await B(d, 'Opções').click(); await B(d, 'Me senti em risco').click(); await d.waitForTimeout(300); await shot(d, '25-risco'); await B(d, 'Bloquear').click(); await d.getByText('Este perfil some do seu celular').waitFor(); await B(d, 'Bloquear').click(); await d.getByText('Perfil bloqueado').waitFor(); await d.locator('#nav button').nth(2).click(); await d.screenshot({ path: '/tmp/shots/16-ia.png', fullPage: true })
console.log('E2E OK. Erros no console:', errs.filter(e => !/7001/.test(e)))
await br.close(); srv.close(); r2.close(); process.exit(0)
