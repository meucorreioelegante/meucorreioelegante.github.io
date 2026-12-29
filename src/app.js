import * as C from './core.js'
import { relayNet, RELAYS } from './net.js'
import { demoNet, DEMO_ME, DEMO_WANTS } from './demo.js'
import { CITIES, nearest } from './cities.js'
import * as M from './model.js'
import * as G from './gap.js'
import { h, $, paint, toast, sheet, btn } from './ui.js'

const COLORS = ['azul', 'rosa', 'verde', 'amarelo']
const color = pk => COLORS[parseInt(pk.slice(0, 6), 16) % 4]

// ---------- Estado, guardado só neste aparelho ----------
const KEY = 'correio-elegante'
const fresh = () => ({ sk: '', me: null, wants: {}, geo: null, km: 25, gps: false, gpsAt: 0, day: null, seen: {}, likes: {}, talks: {}, ended: {}, pub: 0, relays: RELAYS,
  log: {}, priv: {}, skip: {}, nets: null, anchor: null, peers: 0, dirty: true, share: false, shared: 0, merged: 0, group: '', adult: 0, tries: [],
  dates: [], looks: {}, denied: {}, kept: {}, focus: [], block: {}, due: {}, met: {}, pics: [], picPub: null, paused: null, unpaused: 0, hidden: false, since: 0 })
let S = fresh(), demo = false, net = null, sk = null, pk = '', tab = 'hoje', open = null, stop = [], timer
const load = () => { try { const s = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; if (s.me) s.me = C.cleanProfile(s.me); return s } catch { return fresh() } }
const save = () => { if (!demo) try { localStorage.setItem(KEY, JSON.stringify(S)) } catch { toast('Sem espaço para guardar tudo neste aparelho.') } }
const today = () => new Date().toLocaleDateString('sv')

// ---------- IA: tudo acontece neste aparelho ----------
let AI = null, people = []
// Percepções só contam de quem teve o encontro confirmado pelos dois.
const seenMe = () => G.views({ ...S.me.answers, ...S.priv }, Object.fromEntries(Object.entries(S.looks).filter(([p]) => S.met[p])), S.denied)
const meAI = () => ({ age: S.me.age, answers: { ...S.me.answers, ...S.priv }, soft: Object.fromEntries(Object.entries(seenMe()).map(([id, v]) => [id, v.p])) })
// A IA aprende com a pessoa como ela foi no encontro, não só como ela se descreveu.
const lived = () => Object.values(S.log).map(r => { const soft = {}
  for (const id in r.seen) { const n = C.ALL.find(q => q.id === id).o.length, s = Array(n).fill(0); s[r.seen[id]] += .75; s[r.p.answers[id] ?? r.seen[id]] += .25; soft[id] = s }
  return { ...r, p: { ...r.p, answers: { ...r.p.answers, ...r.seen }, soft } } })
const f32 = { out: w => { const b = new Uint8Array(w.buffer); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }, in: t => new Float32Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer) }
function brain() {
  if (AI) return AI
  try { const a = S.anchor?.map(f32.in), l = S.nets?.map(f32.in), ok = x => x?.length === M.NETS && x.every(w => w.length === M.SIZE); AI = { anchor: ok(a) ? a : M.freshNets(), local: null, peers: S.peers }; AI.local = ok(l) ? l : AI.anchor } catch { AI = { anchor: M.freshNets(), peers: 0 }; AI.local = AI.anchor }
  return AI
}
const signals = () => Object.values(S.log).reduce((n, r) => n + r.y.filter(x => x != null).length, 0)
// k: 0 curtiu, 1 a conversa rendeu, 2 quer rever
function learn(p, k, v) {
  const r = S.log[p.pk] ??= { p: { age: p.age, answers: p.answers }, y: [null, null, null], at: Date.now() }
  if (r.y[k] === v) return
  r.y[k] = v; S.dirty = true
  const ids = Object.keys(S.log); if (ids.length > 400) delete S.log[ids.sort((a, b) => S.log[a].at - S.log[b].at)[0]]
  save()
}
let training = null
const study = () => training ??= (async () => {
  while (S.dirty) { S.dirty = false; const m = brain(); m.local = await M.train(meAI(), S.wants, lived(), m.anchor); S.nets = m.local.map(f32.out); save() }
})().finally(() => { training = null })
// Uma vez por semana: busca o que a rede aprendeu e, se a pessoa aceitou, contribui.
async function together() {
  if (demo || Date.now() - S.merged < 7 * 864e5) return
  const got = (await net.query(C.modelFilter)).map(C.readModel).map(M.unpack).filter(Boolean), m = brain(), cand = M.merge(got), log = lived()
  if (cand && M.better(cand, m.anchor, meAI(), S.wants, log)) { m.anchor = cand; m.peers = S.peers = got.length; S.anchor = cand.map(f32.out); S.dirty = true; await study() }
  S.merged = Date.now(); save()
  if (S.share && log.length >= 20) { await net.publish(await C.modelEvent(M.pack(m.local))); S.shared = Date.now(); save() }
}

// ---------- Fotos ----------
const album = new Map()                                   // só na memória: as fotos dos outros não ficam guardadas neste celular
async function loadPics(p) {
  const want = p.photos.filter(x => !album.has(x))
  if (want.length) for (const ev of await net.query(C.photoFilter(p.pk, gk))) { const d = C.readPhoto(ev, gk), k = d && C.photoHash(d); if (want.includes(k)) album.set(k, d) }
  return p.photos.map(x => album.get(x)).filter(Boolean)
}
async function publishPics() {
  const key = S.me.photos.join(), used = S.picPub?.n ?? 0; if (S.picPub?.key === key && Date.now() - S.picPub.at < 7 * 864e5) return
  if (S.picPub) await new Promise(r => setTimeout(r, 1100))
  for (let i = 0; i < Math.max(used, S.pics.length); i++) await net.publish(C.photoEvent(sk, i, S.pics[i] ?? '', gk))
  S.picPub = { key, n: S.pics.length, at: Date.now() }; save()
}
async function dropPics() { const n = S.picPub?.n ?? 0; for (let i = 0; i < n; i++) await net.publish(C.photoEvent(sk, i, '', gk)); S.picPub = null; save() }
function gallery(p, mine) {
  const box = h('div', { className: 'galeria', tabIndex: 0, ariaLabel: `Fotos de ${p.name}` }), put = L => { box.replaceChildren(...L.map((d, i) => h('figure', null, h('img', { src: d, alt: `Foto ${i + 1} de ${L.length} de ${p.name}` }), L.length > 1 && h('figcaption', null, `${i + 1} de ${L.length}`)))); box.hidden = !L.length }
  put(mine ? S.pics : p.photos.map(x => album.get(x)).filter(Boolean)); if (!mine) loadPics(p).then(put, () => {})
  return box
}

let gk = null                                            // chave do grupo
async function start() {
  if (!demo && !S.adult) return askAge(start)
  if (!demo && S.group !== C.NET) await leaveOldNet()
  gk = C.groupKey(demo ? S.group : C.NET)
  sk = C.hexToBytes(S.sk); pk = C.getPublicKey(sk)
  AI = null
  if (demo) { net = await demoNet(pk, S.me, gk) } else net = relayNet(S.relays)
  if (!demo && !S.pics.length && S.me.photos.length) loadPics({ ...S.me, pk }).then(L => { if (L.length === S.me.photos.length) { S.pics = L; save() } }, () => {})
  listen(); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) listen() }, 60000)
  if (!demo && Date.now() - S.pub > 7 * 864e5) publishMe().catch(() => {})
  together().catch(() => {}); follow().catch(() => {}); if (S.paused && !S.hidden) hide().catch(() => {})
  go('hoje')
}
async function publishMe(onTick) {
  if (S.paused) return
  await publishPics()
  const geo = C.geohash(S.geo[0], S.geo[1])
  await net.publish(C.sign(await C.mine(C.profileTemplate(S.me, geo, pk, gk), C.POW_BITS, onTick), sk))
  S.pub = Date.now(); save()
}

// ---------- Escuta: resposta aos meus bilhetes e mensagens ----------
function listen() {
  stop.forEach(f => f()); stop = []
  const waiting = Object.keys(S.likes).filter(p => !S.talks[p] && !S.ended[p])
  const tags = new Map(waiting.map(p => { const ck = C.pairKey(sk, p); return [C.likeTag(ck, p), [p, ck]] }))
  for (let i = 0, k = [...tags.keys()]; i < k.length; i += 50)
    stop.push(net.subscribe({ kinds: [C.KIND], '#d': k.slice(i, i + 50) }, ev => {
      const hit = tags.get(ev.tags.find(t => t[0] === 'd')?.[1])
      if (hit && !S.talks[hit[0]] && !S.ended[hit[0]] && C.readLike(ev, hit[1], hit[0])) matched(hit[0])
    }))
  // conversas encerradas seguem ouvidas por 60 dias, só para receber percepções do encontro
  const chats = [...Object.keys(S.talks), ...Object.keys(S.ended).filter(p => !S.block[p] && !S.talks[p] && Date.now() - S.ended[p] < 60 * 864e5 && S.met[p])]
  if (chats.length) {
    const by = new Map(chats.map(p => { const ck = C.pairKey(sk, p); return [C.chatTag(ck), [p, ck]] }))
    stop.push(net.subscribe({ kinds: [C.KIND], '#t': [...by.keys()] }, ev => {
      const hit = by.get(ev.tags.find(t => t[0] === 't')?.[1]); if (!hit) return
      const m = C.readChat(ev, hit[1], pk, hit[0]); if (m) received(hit[0], m)
    }))
  }
}
function matched(p) {
  S.talks[p] = { who: S.likes[p], lead: C.lead(S.me, S.likes[p]), at: Date.now(), msgs: [], read: 0 }; delete S.likes[p]; save(); listen()
  const w = S.talks[p].who
  if (tab === 'conversas' && !open) go('conversas'); else nav()
  const d = sheet(h('div', { className: 'par' }, h('div', { className: 'varal' }, [...'abcdefg'].map((_, i) => h('i', { className: COLORS[i % 4] }))),
    h('h2', null, `${w.name} também mandou um bilhete`), h('p', null, 'A conversa de vocês está aberta. Só vocês dois conseguem ler.'),
    btn('Abrir conversa', () => { d.close(); chat(p) }), btn('Depois', () => d.close(), 'leve')))
}
function received(p, m) {
  if (m.k === 'olhar') {
    const a = m.f !== pk && !S.block[p] && G.cleanLook(m.x); if (!a) return
    const mine = S.looks[p] ??= {}; for (const id in a) if (!(mine[id]?.at > m.at)) mine[id] = { v: a[id], at: m.at }
    S.dirty = true; return save()
  }
  const t = S.talks[p]; if (!t || t.msgs.some(x => x.id === m.id)) return
  // Quando sou eu que conduzo, meu celular descarta o que vier antes da minha primeira mensagem.
  if (m.f !== pk && m.k !== 'fim' && t.lead === 'eu' && !t.free) { const first = t.msgs.find(x => x.f === pk); if (!first || m.at < first.at) { if (!t.drop) { t.drop = true; save(); if (open === p) drawMsgs(p) } return } }
  if (m.k === 'fim') {
    S.ended[p] = Date.now(); delete S.talks[p]; save(); listen()
    if (m.f !== pk) toast(`${t.who.name} encerrou a conversa.`)
    if (open === p || tab === 'conversas') go('conversas'); return
  }
  const wasShut = open === p && !document.querySelector('.chat form')
  if (m.k === 'par' && m.x === 'sim' && m.at > Math.max(S.unpaused, S.since) && !S.paused && t.msgs.some(x => x.k === 'par' && x.x === 'convite' && x.f !== m.f)) pause(p)
  if (m.k === 'encontro' && m.at > S.since) meeting(p, t, m)
  if (m.k === 'resposta' && m.x === 'sim' && m.at > S.since) { const c = t.msgs.findLast(x => x.k === 'convite' && x.f !== m.f && x.at <= m.at); if (c) t.meet = plan(c.x)?.d ?? 0 }
  t.msgs.push(m); if (t.msgs.filter(x => x.f === pk).length >= 5 && t.msgs.filter(x => x.f !== pk).length >= 5) learn({ ...t.who, pk: p }, 1, 1)
  t.msgs.sort((a, b) => a.at - b.at)
  if (t.drop && m.f === pk) { t.drop = false; listen() }  // cópia restaurada: as mensagens podem chegar fora de ordem
  if (open === p) { t.read = Date.now(); wasShut ? chat(p) : drawMsgs(p) }
  save(); if (!open) tab === 'conversas' ? go('conversas') : nav()
}
async function say(p, msg) {
  const ev = C.chatEvent(sk, p, msg)
  await net.publish(ev)
  const m = C.readChat(ev, C.pairKey(sk, p), pk, p); if (m) received(p, m)
}

// ---------- Navegação ----------
const unread = () => Object.values(S.talks).filter(t => t.msgs.some(m => m.f !== pk && m.at > t.read) || !t.read).length
function navEl() {
  const n = unread()
  return h('nav', { id: 'nav' }, [['hoje', 'Hoje'], ['conversas', 'Conversas'], ['perfil', 'Meu perfil']].map(([k, t]) =>
    h('button', { type: 'button', onclick: () => go(k), 'aria-current': tab === k ? 'page' : null }, t, k === 'conversas' && n ? h('b', { ariaLabel: n + ' novas' }, String(n)) : null)))
}
const nav = () => document.getElementById('nav')?.replaceWith(navEl())
function go(t) { tab = t; open = null; ({ hoje, conversas, perfil })[t]() }
const page = (...k) => paint(demo && h('div', { className: 'aviso' }, 'Demonstração com pessoas inventadas. ', h('button', { type: 'button', className: 'link', onclick: () => { net?.close(); clearInterval(timer); demo = false; net = null; tab = 'hoje'; open = null; stop = []; S = load(); S.sk && S.me ? start() : welcome() } }, 'Sair')), h('main', null, k), navEl())

// ---------- O encontro só existe quando os dois confirmam ----------
// Um lado sozinho nunca trava o outro. Confirmado pelos dois, cada um deve o SEU retorno, e só ele se destrava.
const WEEK = 7 * 864e5
function meeting(p, t, m) {
  if (m.x === 'nao') { t.mine = t.theirs = 0; if (m.f !== pk) toast(`${t.who.name} não confirmou o encontro. Nada muda para você.`); return }
  t[m.f === pk ? 'mine' : 'theirs'] = m.at; t.meet = 0
  if (t.mine && t.theirs && Math.abs(t.mine - t.theirs) < WEEK) { S.met[p] = (S.met[p] ?? 0) + 1; S.due[p] = { who: { ...t.who, photo: '' }, at: Date.now() }; t.mine = t.theirs = 0; toast('Encontro confirmado pelos dois') }
}
const asked = t => t.theirs && !t.mine && Date.now() - t.theirs < WEEK
const answer = async (p, x) => { try { await say(p, { k: 'encontro', x }); if (S.due[p]) feedback(p); else if (x === 'sim') toast('Agora falta a outra pessoa confirmar. Enquanto isso, nada trava.'); else open === p && drawMsgs(p) } catch { toast('Não saiu. Confira a internet e tente de novo.') } }
function wemet(p) {
  const n = S.talks[p].who.name, d = sheet(h('h2', null, `Você e ${n} se encontraram?`), h('p', null, 'O encontro só conta quando os dois confirmam. Depois disso, cada um conta como foi antes de receber novas sugestões.'),
    btn('Sim, nos encontramos', () => { d.close(); answer(p, 'sim') }), btn('Me senti em risco', () => { d.close(); danger({ ...S.talks[p].who, pk: p }) }, 'leve'), btn('Ainda não', () => { S.talks[p].meet = 0; save(); d.close() }, 'leve'))
}
// Pedir ajuda não depende de o outro confirmar nada, e ele não é avisado.
function danger(w) {
  const d = sheet(h('h2', null, 'Sua segurança vem primeiro'), h('p', null, `${w.name} não é avisado de nada do que você fizer aqui.`), h('a', { className: 'btn', href: 'tel:190' }, 'Ligar para 190, emergência'), h('a', { className: 'btn leve', href: 'tel:180' }, 'Ligar para 180, Central de Atendimento à Mulher'),
    btn('Bloquear', () => { d.close(); block(w, true) }, 'leve'), btn('Fechar', () => d.close(), 'leve'))
}
async function tell(p, when = '') {
  const w = S.talks[p].who, text = `Vou encontrar ${w.name}, ${w.age}, que conheci no Correio Elegante${when ? `, ${when}` : ''}. O código do perfil é ${p.slice(0, 12)}. Se eu não der notícia até a hora combinada, me ligue.`
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Texto copiado. Cole na conversa com quem você confia.') } } catch (e) { if (e.name !== 'AbortError') sheet(h('h2', null, 'Copie e mande a alguém'), h('p', null, text)) }
}

// ---------- Encontramos alguém ----------
async function hide() { await dropPics(); await new Promise(r => setTimeout(r, 1100)); await net.publish(C.blankEvent(sk, gk, S.geo)); S.hidden = true; save() }
function pause(p) { S.paused = { pk: p, name: S.talks[p].who.name, at: Date.now() }; S.hidden = false; S.day = null; save(); toast('Perfis pausados. Que seja bom!'); hide().catch(() => toast('O perfil será recolhido quando houver internet.')) }
async function resume() { S.paused = null; S.unpaused = Date.now(); save(); await new Promise(r => setTimeout(r, 1100)); try { await publishMe(); toast('Seu perfil voltou') } catch { S.pub = 0; save(); toast('O perfil volta quando houver internet.') } if (tab === 'hoje' && !open) hoje() }
function found(p) {
  const n = S.talks[p].who.name, d = sheet(h('h2', null, 'Encontramos alguém'), h('p', null, `Se ${n} aceitar, os dois perfis saem do ar e nenhum de vocês recebe sugestões. A conversa continua aqui.`), h('p', null, 'Qualquer um pode voltar quando quiser. O app não avisa o outro.'),
    btn('Propor pausa a dois', async () => { d.close(); try { await say(p, { k: 'par', x: 'convite' }) } catch { toast('O convite não saiu. Tente de novo.') } }), btn('Cancelar', () => d.close(), 'leve'))
}

// ---------- Três olhares ----------
const insights = () => { const V = seenMe(), said = { ...S.me.answers, ...S.priv }
  return { V, gaps: Object.entries(V).filter(([, v]) => v.gap), blank: Object.entries(V).filter(([id, v]) => said[id] === undefined && v.p[v.top] >= .5 && !S.denied[id]), found: G.contradictions(lived(), S.wants).filter(f => f.type !== 'confirma' && !S.kept[f.id + f.i]).slice(0, 3) } }
const novas = () => { const I = insights(); return I.gaps.length + I.blank.length + I.found.filter(f => f.type !== 'descoberta').length }
function olhares() {
  tab = 'perfil'; open = 'olhares'
  const { V, gaps, blank, found: F } = insights(), said = { ...S.me.answers, ...S.priv }, q = id => C.ALL.find(x => x.id === id)
  const redo = t => { S.dirty = true; save(); toast(t); olhares() }
  const setMe = (id, v) => { const hidden = id in S.priv; (hidden ? S.priv : S.me.answers)[id] = v; delete S.skip[id]; if (!hidden) publishMe().catch(() => { S.pub = 0; save() }); redo('Resposta atualizada') }
  const line = (a, b) => h('li', null, h('span', null, a), h('strong', null, b)), ids = [...new Set(S.dates.map(d => d.pk))], again = ids.filter(p => S.dates.filter(d => d.pk === p).length > 1).length
  const same = Object.entries(V).filter(([id, v]) => said[id] === v.top)
  page(h('button', { type: 'button', className: 'link', onclick: () => go('perfil') }, 'Voltar'), h('h1', null, 'Três olhares sobre você'), h('p', null, 'O que você diz, o que as suas escolhas mostram e o que as pessoas perceberam ao vivo. Só você vê esta página.'),
    gaps.map(([id, v]) => h('section', { className: 'olhar' }, h('h2', null, q(id).s), h('ul', null, line('Você disse', q(id).o[said[id]]), line(`Mais percebido, entre ${v.n} pessoas`, q(id).o[v.top])),
      h('div', { className: 'acoes' }, btn('Não sou assim', () => { S.denied[id] = 1; redo('Certo. Vale a sua palavra') }, 'leve'), btn('Faz sentido, atualizar', () => setMe(id, v.top))))),
    blank.map(([id, v]) => h('section', { className: 'olhar' }, h('h2', null, q(id).s), h('p', null, `Você ainda não respondeu. Entre ${v.n} pessoas, o mais percebido foi “${q(id).o[v.top]}”.`), h('div', { className: 'acoes' }, btn('Não sou assim', () => { S.denied[id] = 1; redo('Anotado') }, 'leve'), btn('É isso mesmo', () => setMe(id, v.top))))),
    F.map(f => { const o = q(f.id).o[f.i], keep = btn('Manter como está', () => { S.kept[f.id + f.i] = 1; redo('Mantido') }, 'leve'), w = S.wants[f.id]
      return h('section', { className: 'olhar' }, h('h2', null, `${q(f.id).s} da outra pessoa`),
        h('p', null, f.type === 'gosta do que não pediu' ? `Você não marcou “${o}”, mas parece se dar melhor com quem é assim.` : f.type === 'não gosta do que pediu' ? `Você aceita “${o}”, mas parece se empolgar menos com quem é assim.` : `Você parece se ${f.d > 0 ? 'dar melhor' : 'empolgar menos'} com quem responde “${o}”.`, ` Vi isso em ${f.n} pessoas.`),
        f.type === 'descoberta' ? keep : h('div', { className: 'acoes' }, keep, btn(f.d > 0 ? 'Passar a aceitar' : 'Deixar de aceitar', () => { w.ok = f.d > 0 ? [...w.ok, f.i] : w.ok.filter(x => x !== f.i); redo('Preferência atualizada') }))) }),
    same.length ? [h('h2', null, 'Onde a sua palavra e o olhar dos outros batem'), h('ul', { className: 'bate' }, same.map(([id, v]) => line(q(id).s, q(id).o[v.top])))] : null,
    !gaps.length && !blank.length && !F.length && !same.length && h('p', null, `Ainda não há o que comparar. As percepções aparecem a partir de ${G.MIN_PEOPLE} pessoas que você encontrou, sempre somadas e sem nomes.`),
    h('h2', null, 'Seus encontros'), h('p', null, ids.length ? `${ids.length} ${ids.length === 1 ? 'pessoa' : 'pessoas'}. ${again ? `Com ${again}, houve segundo encontro.` : 'Nenhum segundo encontro ainda.'}` : 'Nenhum registrado ainda.'))
}

// ---------- Hoje ----------
// ---------- Onde a pessoa está ----------
const kmTo = p => (p.geo && S.geo ? C.distance(S.geo, C.center(p.geo)) : Infinity)
const away = p => { const d = kmTo(p); return !Number.isFinite(d) ? '' : d < 5 ? ', a menos de 5 km' : `, a uns ${d < 20 ? Math.round(d) : Math.round(d / 5) * 5} km` }
const kmName = k => (k ? `Até ${k} km` : 'Qualquer distância')
const place = (la, lo) => { const [c, dist] = nearest(la, lo); return { geo: C.center(C.geohash(la, lo)), city: dist < .3 ? c[0] : `Perto de ${c[0]}` } }
const locate = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(g => ok(place(g.coords.latitude, g.coords.longitude)), no, { timeout: 12000, maximumAge: 6e5 }) : no(new Error('sem localização')))
// Só enquanto o app está aberto, e só para quem escolheu usar a localização. Mudou de lugar, o perfil muda junto.
async function follow() {
  if (demo || !S.gps || S.paused || Date.now() - S.gpsAt < 18e5) return
  S.gpsAt = Date.now(); const w = await locate(); if (C.geohash(...w.geo) === C.geohash(...S.geo)) return save()
  S.geo = w.geo; S.me.city = w.city; if (S.day) S.day.deck.length = S.day.i; save(); await publishMe(); if (tab === 'hoje' && !open) hoje()
}
let turn = 0                                              // só a chamada mais recente pode desenhar a tela
async function hoje() {
  if (S.paused) return page(h('h1', null, `Você e ${S.paused.name}`), h('p', null, 'Os perfis estão pausados. Ninguém novo aparece para você, e você não aparece para ninguém.'), S.talks[S.paused.pk] && btn('Abrir conversa', () => chat(S.paused.pk)), S.due[S.paused.pk] && btn('Contar como foi o encontro', () => feedback(S.paused.pk), 'leve'), btn('Voltar a procurar', resume, 'leve'))
  const owe = Object.keys(S.due)[0]
  if (owe) return page(h('h1', null, `Como foi com ${S.due[owe].who.name}?`), h('p', null, 'Vocês dois confirmaram o encontro. Conte como foi para receber novas sugestões. Leva um minuto, e a outra pessoa não vê suas respostas.'), btn('Contar como foi', () => feedback(owe)), btn('Me senti em risco', () => danger({ ...S.due[owe].who, pk: owe }), 'leve'))
  if (S.day?.date !== today()) S.day = { date: today(), deck: [], i: 0 }
  const D = S.day, wait = t => page(h('h1', null, 'Hoje'), h('p', { className: 'quieto', role: 'status' }, t)), my = ++turn, here = () => my === turn && tab === 'hoje' && !open
  if (D.i >= D.deck.length && D.deck.length < C.PER_DAY) {
    wait('Lendo os perfis da sua região…')
    try {
      const newest = new Map()
      const gone = new Map()
      for (const ev of await net.query(C.profileFilter(gk, S.geo, S.km))) { const p = C.readProfile(ev, gk); if (p && !(newest.get(p.pk)?.at >= p.at)) newest.set(p.pk, p); else if (!p && C.isBlank(ev, gk)) gone.set(ev.pubkey, Math.max(ev.created_at, gone.get(ev.pubkey) ?? 0)) }
      newest.delete(pk); for (const [k, at] of gone) if (newest.get(k)?.at <= at) newest.delete(k)
      people = [...newest.values()].filter(p => !S.km || kmTo(p) <= S.km)
      const skip = new Set([...Object.keys(S.seen), ...Object.keys(S.likes), ...Object.keys(S.talks), ...Object.keys(S.ended), ...D.deck.map(p => p.pk)])
      if (S.dirty) { if (here()) wait('Aprendendo com as suas escolhas…'); await study() }
      D.deck.push(...M.rank(brain(), meAI(), S.wants, C.eligible(S.me, S.wants, people, skip, today()), C.PER_DAY - D.deck.length)); save()
    } catch (e) { console.warn(e); toast('Não deu para falar com os mensageiros. Confira a internet e tente de novo.') }
    if (!here()) return
  }
  const p = D.deck[D.i], due = pending(), left = C.ALL.filter(q => !answered().has(q.id)).length
  const extra = [novas() > 0 && h('div', { className: 'dica' }, h('p', null, 'A Casamenteira percebeu algo sobre você.'), btn('Ver os três olhares', olhares, 'leve')),
    due && h('div', { className: 'dica' }, h('p', null, asked(due[1]) ? `${due[1].who.name} disse que vocês se encontraram.` : `Você e ${due[1].who.name} se encontraram?`), btn('Responder', () => wemet(due[0]), 'leve')),
    left > 0 && S.asked !== today() && h('div', { className: 'dica' }, h('p', null, 'A Casamenteira tem perguntas novas para você.'), btn('Responder', interview, 'leve'))]
  if (!p) return page(h('h1', null, 'Hoje'), D.deck.length >= C.PER_DAY
    ? h('p', null, `Você já viu as ${C.PER_DAY} pessoas de hoje. Amanhã tem mais. Que tal usar o tempo em quem já respondeu?`)
    : h('p', null, D.deck.length ? 'Por enquanto não há mais ninguém que combine com seus filtros.' : 'Ainda não há ninguém por perto que combine com seus filtros. Quanto mais gente conhecer o app, maiores as suas chances.'),
    extra, Object.keys(S.talks).length ? btn('Ver conversas', () => go('conversas')) : null,
    D.deck.length < C.PER_DAY && btn('Procurar de novo', hoje, 'leve'),
    D.deck.length < C.PER_DAY && !demo && btn('Divulgar o app', spread, 'leve'),
    D.deck.length < C.PER_DAY && S.km > 0 && btn((k => k ? `Procurar até ${k} km` : 'Procurar em qualquer distância')(C.RADIUS[C.RADIUS.indexOf(S.km) + 1]), () => { S.km = C.RADIUS[C.RADIUS.indexOf(S.km) + 1] ?? 0; save(); hoje() }, 'leve'))
  page(D.i === 0 && extra, h('div', { className: 'topo' }, h('h1', null, 'Hoje'), h('span', null, `${D.i + 1} de ${D.deck.length}`)), card(p),
    h('div', { className: 'acoes' }, btn('Agora não', () => next(p), 'leve'), btn('Mandar bilhete', e => like(p, e.target))),
    h('p', { className: 'quieto pequeno' }, `${p.name} só descobre se também mandar um para você.`))
}

// ---------- Entrevista ----------
const answered = () => new Set([...Object.keys(S.me.answers), ...Object.keys(S.priv), ...Object.keys(S.skip)])
function interview() {
  tab = 'hoje'; open = 'entrevista'
  const said = [], fresh = {}, only = h('input', { type: 'checkbox' })
  const leave = async () => {
    S.asked = today(); if (Object.keys(fresh).length) { S.dirty = true; save()
      if (Object.keys(fresh).some(k => k in S.me.answers)) publishMe().catch(() => toast('As respostas ficaram salvas, mas o perfil não foi atualizado. O app tenta de novo depois.')) }
    save(); go('hoje') }
  const ask = () => {
    const f = S.focus.find(id => !answered().has(id)), n = f ? { q: C.ALL.find(q => q.id === f), why: 'encontro' } : M.nextQuestion(brain(), meAI(), people, answered()), q = n?.q
    const why = !n ? '' : n.why === 'encontro' ? 'Pergunto por causa de um encontro que fugiu do seu padrão.' : n.why === 'move' ? 'Pergunto porque isso está pesando nas suas sugestões.' : n.why === 'divide' ? 'Pergunto porque as pessoas da sua região se dividem bastante nisso.' : ''
    paint(h('div', { className: 'chat' }, h('header', null, h('button', { type: 'button', className: 'link', onclick: leave }, 'Parar por aqui'), h('h1', null, 'Casamenteira'), h('span', null, `${said.length}`)),
      h('div', { id: 'msgs', 'aria-live': 'polite' }, h('div', { className: 'msg ela' }, 'Oi! Sou a IA do app. Vou perguntar coisas do dia a dia e usar as respostas, junto com as suas escolhas, para achar gente que combine com você. Não existe resposta certa.'),
        said.map(([t, a]) => [h('div', { className: 'msg ela' }, t), h('div', { className: 'msg eu' }, a)]),
        h('div', { className: 'msg ela' }, q ? q.t : 'Era tudo o que eu queria saber. Agora aprendo com as suas escolhas e com os encontros.', why && h('small', null, why)),
        q ? h('div', { className: 'chips' }, q.o.map((t, i) => h('button', { type: 'button', onclick: () => { (only.checked ? S.priv : S.me.answers)[q.id] = i; fresh[q.id] = i; said.push([q.t, t]); save(); ask() } }, t)), h('button', { type: 'button', className: 'pular', onclick: () => { S.skip[q.id] = 1; said.push([q.t, 'Pular']); save(); ask() } }, 'Pular')) : btn('Ver sugestões', leave),
        q && h('label', { className: 'liga' }, only, 'Só a IA pode ver (não aparece no perfil)'))))
    const b = document.getElementById('msgs'); b.scrollTop = b.scrollHeight
  }
  ask()
}

// ---------- Depois do encontro ----------
const pending = () => Object.entries(S.talks).find(([, t]) => asked(t) || t.meet && !t.mine && Date.now() > t.meet)
function feedback(p) {
  const w = { ...S.due[p].who, pk: p }, A = {}, seen = {}, met = S.dates.some(d => d.pk === p), send = h('input', { type: 'checkbox', checked: true }), L = G.looksFor(S.log[p]?.seen)
  const Q = (k, t, o) => [h('h3', null, t), chips(o.map((x, i) => [i, x]), v => A[k] === v, v => A[k] = v)]
  const over = () => { delete S.due[p]; save(); d.close(); study(); if (tab === 'hoje' && !open) hoje(); else if (open === p) drawMsgs(p) }
  const d = sheet(h('h2', null, met ? `Mais um encontro com ${w.name}` : `Como foi com ${w.name}?`), h('p', null, `${w.name} não vê estas respostas.`),
    Q('safe', 'Você se sentiu em segurança?', ['Sim', 'Não']), Q('again', 'Você quer ver de novo?', ['Quero', 'Talvez', 'Não']), Q('talk', 'A conversa fluiu?', ['Sim', 'Mais ou menos', 'Não']),
    L.length ? [h('h2', null, `Como ${w.name} é ao vivo`), h('p', null, 'Pelo que você viu, não pelo que estava no perfil.'), L.map(q => [h('h3', null, q.s), chips([...q.o.map((x, i) => [i, x]), [-1, 'Não deu para saber']], v => seen[q.id] === v, v => seen[q.id] = v)]),
      h('label', { className: 'liga' }, send, `Mandar só esta parte para ${w.name}. O app junta com a de outras pessoas e mostra a partir de ${G.MIN_PEOPLE}, sem nomes.`)] : null,
    btn('Guardar', () => {
      if (A.safe === 1) { S.dates.push({ pk: p, y: 0, at: Date.now() }); learn(w, 2, 0); over(); return danger(w) }  // sem mais perguntas, e nada é enviado à outra pessoa
      if (A.again == null || A.safe == null) return toast('Diga se sentiu segurança e se quer ver de novo.')
      const y = [1, .5, 0][A.again], a = Object.fromEntries(Object.entries(seen).filter(([, v]) => v >= 0))
      const others = [...new Set(S.dates.map(x => x.pk))].filter(x => x !== p && S.log[x]).map(x => ({ answers: { ...S.log[x].p.answers, ...S.log[x].seen } })), odd = G.unusual(S.dates, { pk: p, y })
      if (A.talk != null) learn(w, 1, [1, .5, 0][A.talk]); learn(w, 2, y)
      const r = S.log[p]; r.w = 1; r.seen = { ...r.seen, ...a }; S.dates.push({ pk: p, y, at: Date.now() }); S.dirty = true
      if (send.checked && Object.keys(a).length) net.publish(C.chatEvent(sk, p, { k: 'olhar', x: JSON.stringify(a) })).catch(() => toast('Sua percepção não saiu: sem internet.'))
      over(); listen()
      if (odd) surprise(r, odd, others); else toast(y === 1 ? 'Que bom! Conte isso para a pessoa.' : 'Guardado. Isso muda as próximas sugestões.') }),
    btn('Prefiro não falar sobre isso', () => { over(); toast('Tudo bem. Nada foi registrado.') }, 'leve'))
}
// Um encontro que foge do padrão da própria pessoa: perguntar o porquê vale mais do que tirar a média.
function surprise(r, odd, others) {
  const d = sheet(h('h2', null, `Este foi bem ${odd} do que os seus outros encontros`), h('p', null, 'O que você acha que pesou mais?'), G.WHY.map(([t, k], i) => btn(t, () => {
    r.w *= k; S.dirty = true; const a = { ...r.p.answers, ...r.seen }, ids = i === 0 ? G.novelty({ answers: a }, others) : [], q = id => C.ALL.find(x => x.id === id)
    S.focus = [...new Set([...ids, ...S.focus])].slice(0, 6); save(); d.close(); study()
    if (!ids.length) return toast('Anotado')
    const e = sheet(h('h2', null, 'Uma pista'), h('p', null, 'O que esta pessoa tinha e as outras quase não tinham:'), h('ul', { className: 'bate' }, ids.map(id => h('li', null, h('span', null, q(id).s), h('strong', null, q(id).o[a[id]])))), h('p', null, 'Vou prestar atenção nisso nas próximas sugestões.'), btn('Entendi', () => e.close()))
  }, 'leve')))
}
function next(p) { learn(p, 0, 0); S.seen[p.pk] = Date.now(); S.day.i++; save(); hoje() }
async function like(p, b) {
  if (Object.values(S.talks).filter(t => t.msgs.length || t.lead !== 'outro').length >= C.MAX_TALKS) {
    const d = sheet(h('h2', null, `Você já tem ${C.MAX_TALKS} conversas`), h('p', null, 'Para ninguém ficar falando sozinho, o limite é esse. Encerre uma conversa parada para abrir espaço.'), btn('Ver conversas', () => { d.close(); go('conversas') })); return
  }
  b.disabled = true; b.textContent = 'Enviando…'
  try { await net.publish(C.likeEvent(sk, p.pk)); S.likes[p.pk] = p; S.day.i++; learn(p, 0, 1); save(); toast('Bilhete enviado'); hoje(); listen() }
  catch { b.disabled = false; b.textContent = 'Mandar bilhete'; toast('O bilhete não saiu. Confira a internet e tente de novo.') }
}
function card(p, mine) {
  const c = C.compare(mine ? {} : S.wants, p), Q = id => C.ALL.find(q => q.id === id)
  const row = id => h('li', null, h('span', null, Q(id).s), h('strong', null, p.answers[id] === undefined ? 'Não respondeu' : Q(id).o[p.answers[id]]))
  const bet = !mine && Object.keys(S.log).length >= 5 ? M.reasons(brain(), meAI(), S.wants, p) : []
  const other = C.ALL.map(q => q.id).filter(id => p.answers[id] !== undefined && !c.met.includes(id) && !c.unmet.includes(id))
  return h('article', { className: 'bilhete ' + color(p.pk) },
    p.photos?.length ? gallery(p, mine) : null,
    h('h2', null, `${p.name}, ${p.age}`), h('p', { className: 'onde' }, p.city + (mine ? '' : away(p))),
    p.open && (mine || S.me.gender === 'h') && h('p', null, 'Quando der par, pode escrever primeiro.'),
    Object.entries(p.prompts).map(([k, t]) => h('blockquote', null, h('span', null, C.PROMPTS[k] + ' '), t)),
    h('div', { className: 'papel' },
      bet.length ? h('p', { className: 'aposta' }, 'Aposta da Casamenteira, pelo que você curtiu antes: ', h('strong', null, bet.map(id => `${Q(id).s.toLowerCase()} (${Q(id).o[p.answers[id]].toLowerCase()})`).join(' e ')), '.') : null,
      c.total ? h('h3', null, c.met.length === c.total ? 'Atende tudo o que você pediu' : `Atende ${c.met.length} de ${c.total} coisas que você pediu`) : null,
      c.met.length ? h('ul', { className: 'sim' }, c.met.map(row)) : null,
      c.unmet.length + c.unknown.length ? [h('h3', null, 'Vale conversar sobre'), h('ul', null, [...c.unmet, ...c.unknown].map(row))] : null,
      other.length ? mine || !c.total ? h('ul', null, other.map(row)) : h('details', null, h('summary', null, 'Outras respostas'), h('ul', null, other.map(row))) : null,
      !mine && h('button', { type: 'button', className: 'link', onclick: () => block(p) }, `Bloquear ${p.name}`)))
}
function block(p, safety) {
  const d = sheet(h('h2', null, `Bloquear ${p.name}?`), h('p', null, 'Este perfil some do seu celular e não consegue mais falar com você.'),
    h('p', null, 'Em caso de ameaça, golpe ou agressão, guarde as mensagens e procure a polícia: 190 em emergência, 180 para violência contra a mulher.'),
    btn('Bloquear', async () => { d.close(); const t = S.talks[p.pk]; S.block[p.pk] = 1; delete S.looks[p.pk]; delete S.due[p.pk]; if (S.paused?.pk === p.pk) resume(); S.ended[p.pk] = Date.now(); delete S.talks[p.pk]; delete S.likes[p.pk]
      if (S.day?.deck[S.day.i]?.pk === p.pk) S.day.i++
      save(); listen(); go(t ? 'conversas' : 'hoje'); toast('Perfil bloqueado') }), btn('Cancelar', () => d.close(), 'leve'))
}

// ---------- Conversas ----------
function conversas() {
  const L = Object.entries(S.talks).sort((a, b) => (b[1].msgs.at(-1)?.at ?? b[1].at) - (a[1].msgs.at(-1)?.at ?? a[1].at)), n = Object.keys(S.likes).length
  page(h('h1', null, 'Conversas'),
    L.length ? h('div', { className: 'lista' }, L.map(([p, t]) => { const m = t.msgs.at(-1), nova = !t.read || t.msgs.some(x => x.f !== pk && x.at > t.read)
      return h('button', { type: 'button', onclick: () => chat(p), className: nova ? 'nova' : '' }, h('i', { className: color(p) }), h('span', null, h('strong', null, t.who.name), h('small', null, m ? (m.f === pk ? 'Você: ' : '') + ({ foto: 'Foto', convite: 'Convite para sair', resposta: RE[m.x] ?? 'Resposta', par: 'Pausar a dois', encontro: 'Sobre o encontro' }[m.k] ?? m.x) : 'Diga oi'))) }))
      : h('p', null, 'Quando alguém que recebeu seu bilhete também mandar um para você, a conversa abre aqui.'),
    h('p', { className: 'quieto' }, n ? `${n} ${n === 1 ? 'bilhete esperando' : 'bilhetes esperando'} resposta.` : 'Nenhum bilhete esperando resposta.'))
}
function chat(p) {
  const t = S.talks[p]; if (!t) return go('conversas')
  tab = 'conversas'; open = p; t.read = Date.now(); save()
  const inp = h('textarea', { rows: 1, maxLength: 1000, placeholder: 'Escreva aqui', ariaLabel: 'Mensagem' })
  const wait = t.lead === 'outro' && !t.msgs.some(m => m.f !== pk)
  const send = async () => { const x = inp.value.trim(); if (!x) return; inp.value = ''; try { await say(p, { k: 'texto', x }) } catch { inp.value = x; toast('A mensagem não saiu. Tente de novo.') } }
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { try { const x = await shrink(file.files[0]); await say(p, { k: 'foto', x }) } catch { toast('Não deu para enviar esta foto.') } file.value = '' } })
  paint(h('div', { className: 'chat' },
    h('header', null, h('button', { type: 'button', className: 'link', onclick: () => go('conversas') }, 'Voltar'), h('h1', null, t.who.name), h('button', { type: 'button', className: 'link', onclick: () => menu(p) }, 'Opções')),
    h('div', { id: 'msgs', 'aria-live': 'polite' }),
    wait ? h('p', { className: 'espera' }, `${t.who.name} começa a conversa, quando e se quiser. Isso não ocupa nenhuma das suas ${C.MAX_TALKS} vagas.`) : h('form', { onsubmit: e => { e.preventDefault(); send() } }, h('button', { type: 'button', className: 'btn leve', onclick: () => file.click() }, 'Foto'), file, inp, h('button', { className: 'btn' }, 'Enviar'))))
  drawMsgs(p)
}
function drawMsgs(p) {
  const box = document.getElementById('msgs'), t = S.talks[p]; if (!box || !t) return
  const k = Object.keys(t.who.prompts), both = t.msgs.some(m => m.f === pk) && t.msgs.some(m => m.f !== pk)
  box.replaceChildren(...[
    !t.msgs.length && t.lead === 'eu' && !t.drop && h('p', { className: 'quieto' }, `${t.who.name} só consegue escrever depois da sua primeira mensagem.`),
    t.drop && h('div', { className: 'dica' }, h('p', null, `${t.who.name} já escreveu. Você pode ler agora ou começar do seu jeito.`), btn('Ler agora', () => { t.free = true; t.drop = false; save(); listen(); drawMsgs(p) }, 'leve')),
    !t.msgs.length && t.lead !== 'outro' && h('div', { className: 'dica' }, h('p', null, 'Comece por algo que a pessoa escreveu:'), k.map(x => h('blockquote', null, h('span', null, C.PROMPTS[x] + ' '), t.who.prompts[x]))),
    ...t.msgs.map(m => h('div', { className: 'msg ' + (m.f === pk ? 'eu' : 'ela') }, m.k === 'foto' ? (m.f === pk || t.ok?.includes(m.id) ? h('img', { src: m.x, alt: 'Foto enviada na conversa' }) : [`${t.who.name} mandou uma foto.`, btn('Ver foto', () => { (t.ok ??= []).push(m.id); save(); drawMsgs(p) }, 'leve')])
      : m.k === 'convite' ? planView(p, t, m) : m.k === 'resposta' ? RE[m.x] ?? 'Resposta'
      : m.k === 'encontro' ? (m.x === 'sim' ? (m.f === pk ? 'Você confirmou que se encontraram.' : `${t.who.name} confirmou que vocês se encontraram.`) : 'Encontro não confirmado.')
      : m.k === 'par' ? [m.x === 'sim' ? 'Aceito: perfis pausados a dois.' : m.f === pk ? 'Você propôs pausar os perfis a dois.' : `${t.who.name} propôs pausar os perfis a dois.`, m.x === 'convite' && m.f !== pk && !S.paused && m.at > S.unpaused && btn('Aceitar', async e => { e.target.disabled = true; try { await say(p, { k: 'par', x: 'sim' }); drawMsgs(p) } catch { e.target.disabled = false; toast('Não saiu. Tente de novo.') } }, 'leve')] : m.x)),
    asked(t) && h('div', { className: 'dica' }, h('p', null, `${t.who.name} disse que vocês se encontraram. Foi isso mesmo?`), h('div', { className: 'acoes' }, btn('Não', () => answer(p, 'nao'), 'leve'), btn('Sim, confirmo', () => answer(p, 'sim'))), btn('Me senti em risco', () => danger({ ...t.who, pk: p }), 'leve')),
    S.due[p] && h('div', { className: 'dica' }, btn('Contar como foi o encontro', () => feedback(p))),
    both && t.msgs.length >= 4 && h('div', { className: 'dica' }, h('p', null, 'Só dá para saber se combina ao vivo.'), btn('Convidar para sair', () => meet(p), 'leve')),
  ].filter(Boolean))
  box.scrollTop = box.scrollHeight
}
// Quem convida propõe o plano inteiro: dia, hora e lugar. Quem recebe aceita, pede outro lugar ou recusa.
const plan = x => { try { const o = JSON.parse(x); return typeof o.t === 'string' && Number.isFinite(o.d) ? { t: o.t.slice(0, 200), d: Math.min(o.d, Date.now() + 9 * 864e5) } : null } catch { return null } }
const RE = { sim: 'Combinado!', lugar: 'Topo, mas prefiro outro lugar. Me sugere mais um?', nao: 'Desta vez não.' }
const lastPlan = t => t.msgs.findLast(m => m.k === 'convite'), replied = (t, m) => t.msgs.find(r => r.k === 'resposta' && r.f !== m.f && r.at >= m.at)
// Depois de um não, quem convidou espera 7 dias ou um convite da outra pessoa.
const mustWait = t => { const c = lastPlan(t), r = c && replied(t, c); return !!r && c.f === pk && r.x === 'nao' && Date.now() - r.at < WEEK }
function meet(p) {
  const t = S.talks[p], n = t.who.name
  if (mustWait(t)) { const d = sheet(h('h2', null, `${n} disse que desta vez não`), h('p', null, `Se ${n} quiser, pode convidar você. Daqui a uma semana você também pode tentar de novo.`), btn('Entendi', () => d.close())); return }
  const sel = (l, o) => { const s = h('select', null, o.map(x => h('option', null, x))); return [h('label', null, l, s), s] }
  const days = [...Array(7)].map((_, i) => new Date(Date.now() + (i + 1) * 864e5).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))
  const [a, dia] = sel('Dia', days), [b, hora] = sel('Período', ['de manhã', 'à tarde', 'no começo da noite']), [c, onde] = sel('Programa', ['um café', 'um almoço', 'um jantar', 'uma caminhada', 'uma exposição', 'um cinema'])
  const lugar = h('input', { maxLength: 80, autocomplete: 'off', placeholder: 'Nome do lugar e bairro' })
  const d = sheet(h('h2', null, 'Convidar para sair'), c, h('label', null, 'Onde', lugar, h('small', null, `Já leve uma sugestão pronta. ${n} pode aceitar ou pedir outro lugar.`)), a, b,
    h('ul', { className: 'cuidados' }, ['Prefira um lugar movimentado e fácil de chegar e de ir embora.', 'Conte a alguém onde e com quem você vai estar.', 'Nunca mande dinheiro, nem em emergência.'].map(x => h('li', null, x))),
    btn('Enviar convite', async () => { if (lugar.value.trim().length < 3) return toast('Escreva onde vai ser.')
      d.close(); const x = JSON.stringify({ t: `${onde.value}, ${lugar.value.trim()}, ${dia.value}, ${hora.value}`, d: Date.now() + (dia.selectedIndex + 1) * 864e5 + 6 * 36e5 })
      try { await say(p, { k: 'convite', x }); toast('Convite enviado') } catch { toast('O convite não saiu. Tente de novo.') } }), btn('Cancelar', () => d.close(), 'leve'))
}
async function reply(p, m, x) {
  try { await say(p, { k: 'resposta', x }) } catch { return toast('A resposta não saiu. Tente de novo.') }
  if (x === 'sim') { const s = sheet(h('h2', null, 'Encontro combinado'), h('p', null, 'Quer avisar alguém de confiança? O app monta a mensagem e você escolhe para quem mandar.'), btn('Avisar alguém', () => { s.close(); tell(p, plan(m.x).t) }), btn('Agora não', () => s.close(), 'leve')) }
}
const planView = (p, t, m) => { const c = plan(m.x); if (!c) return 'Convite'
  return [h('strong', null, 'Convite: '), c.t + '.', m.f !== pk && m === lastPlan(t) && !replied(t, m) && [btn('Aceitar', () => reply(p, m, 'sim')), btn('Topo, mas em outro lugar', () => reply(p, m, 'lugar'), 'leve'), btn('Desta vez não', () => reply(p, m, 'nao'), 'leve')]] }
function menu(p) {
  const w = S.talks[p].who
  const d = sheet(h('h2', null, w.name), btn('Convidar para sair', () => { d.close(); meet(p) }, 'leve'), btn('A gente se encontrou', () => { d.close(); S.due[p] ? feedback(p) : wemet(p) }, 'leve'), btn('Avisar alguém de confiança', () => { d.close(); tell(p) }, 'leve'), btn('Encontramos alguém', () => { d.close(); found(p) }, 'leve'), btn('Me senti em risco', () => { d.close(); danger({ ...w, pk: p }) }, 'leve'), btn('Ver perfil', () => { d.close(); sheet(card({ ...w, pk: p })) }, 'leve'),
    btn('Encerrar com gentileza', async () => { d.close(); if (S.talks[p]?.msgs.length && !S.met[p]) await reason({ ...w, pk: p }); try { await say(p, { k: 'texto', x: 'Gostei de conversar com você, mas não senti que é por aí. Desejo que você encontre alguém especial.' }); await say(p, { k: 'fim', x: '' }); toast('Conversa encerrada') } catch { toast('Não deu para encerrar. Tente de novo.') } }, 'leve'),
    btn(`Bloquear ${w.name}`, () => { d.close(); block({ ...w, pk: p }) }, 'leve'), btn('Fechar', () => d.close()))
}
// Não sair também é informação, mas só ensina sobre gosto quando a falta de vontade foi minha.
const reason = w => new Promise(ok => { const d = sheet(h('h2', null, 'Vocês não chegaram a se encontrar'), h('p', null, `Por quê? ${w.name} não vê.`), [['Não senti vontade', 0], ['Queria, mas não deu para combinar', .8], ['A outra pessoa não quis ou sumiu', null], ['Prefiro não dizer', null]].map(([t, v]) => btn(t, () => { if (v != null) learn(w, 1, v); d.close() }, 'leve'))); d.addEventListener('close', () => ok()) })
async function shrink(file, max = 24000, sizes = [480, 400, 320, 240]) {
  const img = await createImageBitmap(file), c = document.createElement('canvas')
  for (const size of sizes) for (const q of [.8, .65, .5]) {
    const k = Math.min(1, size / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)  // redesenhar também apaga o GPS embutido na foto
    const u = c.toDataURL('image/jpeg', q); if (u.length <= max) return u
  }
  throw new Error('grande')
}

// ---------- Meu perfil ----------
const radius = (v, set) => h('select', { ariaLabel: 'Mostrar pessoas', onchange: e => set(Number(e.target.value)) }, C.RADIUS.map(k => h('option', { value: k, selected: k === v }, kmName(k))))
function perfil() {
  const f = S.relays.join('\n')
  page(h('h1', null, 'Meu perfil'), h('p', { className: 'quieto' }, 'É assim que os outros veem você.'), card({ ...S.me, pk }, true),
    btn('Editar perfil', () => form(0)), btn('Conversar com a Casamenteira', interview, 'leve'),
    btn('Três olhares sobre você', olhares, 'leve'),
    canInstall() && btn('Instalar como app', () => install(), 'leve'),
    !demo && btn('Divulgar o app', spread, 'leve'),
    h('h2', null, 'O que a IA já sabe'), h('p', null, `${Object.keys(S.me.answers).length + Object.keys(S.priv).length} respostas suas e ${signals()} ${signals() === 1 ? 'sinal' : 'sinais'} de curtidas, conversas e encontros. ` + (S.peers ? `Também usa o aprendizado de ${S.peers} celulares.` : 'Por enquanto, aprende só com você.')),
    h('label', { className: 'liga' }, h('input', { type: 'checkbox', checked: S.share, onchange: e => { S.share = e.target.checked; S.merged = 0; save() } }), 'Ajudar a rede a aprender: uma vez por semana, enviar sem identificação só os números do modelo, com ruído. Respostas e escolhas não vão.'),
    h('button', { type: 'button', className: 'link', onclick: () => { S.log = {}; S.dates = []; S.looks = {}; S.focus = []; S.kept = {}; S.nets = S.anchor = null; S.peers = 0; S.dirty = true; AI = null; save(); toast('A IA esqueceu suas escolhas'); perfil() } }, 'Fazer a IA esquecer minhas escolhas'),
    h('h2', null, 'Distância'), h('label', null, 'Mostrar pessoas', radius(S.km, k => { S.km = k; if (S.day) S.day.deck.length = S.day.i; save() })),
    !demo && [h('h2', null, 'Cópia de segurança'), h('p', null, 'Não existe “esqueci a senha”: se perder o celular sem ter uma cópia, o perfil não volta.'), btn('Guardar cópia', backup, 'leve'),
      h('details', null, h('summary', null, 'Mensageiros'), h('p', null, 'São os servidores públicos que carregam os bilhetes. Vocês só se encontram se tiverem pelo menos um em comum.'),
        h('textarea', { id: 'relays', rows: 4, value: f, ariaLabel: 'Endereços dos mensageiros, um por linha' }), btn('Salvar mensageiros', () => {
          const r = document.getElementById('relays').value.split(/\s+/).filter(x => /^wss:\/\/[^\s]+$/.test(x)); if (!r.length) return toast('Escreva ao menos um endereço que comece com wss://')
          S.relays = r; S.pub = 0; save(); location.reload() }, 'leve')),
      h('button', { type: 'button', className: 'link', onclick: wipe }, 'Apagar meu perfil')])
}
function backup() {
  const a = h('input', { type: 'password', autocomplete: 'new-password', minLength: 10 })
  const d = sheet(h('h2', null, 'Guardar cópia'), h('p', null, 'O arquivo leva sua identidade, suas respostas e seus pares, trancados com esta senha. As mensagens não vão junto.'), h('label', null, 'Senha (10 letras ou mais)', a),
    btn('Baixar arquivo', () => { if (a.value.length < 10) return toast('Use pelo menos 10 letras.')
      const bare = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v]))
      const text = C.seal({ ...S, day: null, likes: bare(S.likes), nets: null, anchor: null, dirty: true, merged: 0, talks: Object.fromEntries(Object.entries(S.talks).map(([k, t]) => [k, { ...t, msgs: [] }])), pics: [] }, a.value)
      const u = URL.createObjectURL(new Blob([text], { type: 'application/json' })); h('a', { href: u, download: 'correio-elegante-copia.json' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); d.close() }), btn('Cancelar', () => d.close(), 'leve'))
}
function restore() {
  const f = h('input', { type: 'file', accept: '.json,application/json' }), a = h('input', { type: 'password', autocomplete: 'current-password' })
  const d = sheet(h('h2', null, 'Recuperar perfil'), h('label', null, 'Arquivo da cópia', f), h('label', null, 'Senha', a), btn('Recuperar', async () => {
    try { S = { ...fresh(), ...C.unseal(await f.files[0].text(), a.value), since: Date.now() }; C.getPublicKey(C.hexToBytes(S.sk)); save(); d.close(); start() } catch { S = load(); toast('Arquivo ou senha não conferem.') } }), btn('Cancelar', () => d.close(), 'leve'))
}
function wipe() {
  const d = sheet(h('h2', null, 'Apagar meu perfil?'), h('p', null, 'O app apaga tudo deste celular e pede aos mensageiros que apaguem o perfil. A maioria obedece, mas ninguém consegue garantir que não existam cópias.'),
    btn('Apagar', async () => { try {
      await dropPics()
      await net.publish(C.blankEvent(sk, gk, S.geo))
      
      localStorage.removeItem(KEY); location.reload() } catch { toast('Sem contato com os mensageiros. O perfil não foi apagado; tente de novo com internet.') } }), btn('Cancelar', () => d.close(), 'leve'))
}

// ---------- Criar e editar ----------
let F
const chips = (opts, isOn, toggle, multi) => { const box = h('div', { className: 'chips', role: 'group' }); const draw = () => box.replaceChildren(...opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(!!isOn(v)), onclick: () => { toggle(v); draw() } }, t))); draw(); return box }
const CORE = C.QUESTIONS.slice(0, 5), LAST = CORE.length + 2
function form(step) {
  if (step === 0) F = S.me ? structuredClone({ ...S.me, wants: S.wants, geo: S.geo, pics: S.pics, km: S.km, gps: S.gps }) : F ?? { name: '', age: '', gender: '', seek: [], range: [25, 45], city: '', pics: [], answers: {}, prompts: {}, wants: {}, geo: null, km: 25, gps: false }
  draw(step)
}
function draw(step) {
  const foot = (ok, label = 'Continuar') => h('div', { className: 'acoes' }, btn('Voltar', () => step ? draw(step - 1) : S.me ? go('perfil') : welcome(), 'leve'), btn(label, () => { const e = ok(); e ? toast(e) : draw(step + 1) }))
  const wrap = (...k) => paint(h('main', { className: 'form' }, h('progress', { max: LAST + 1, value: step + 1, ariaLabel: 'Andamento' }), k))
  if (step === 0) {
    // Lista fechada: não existe opção abaixo de 18, nem para si nem para quem procura.
    const ages = (v, set, l, from = 18) => { const e = h('select', { ariaLabel: l, onchange: () => set(Number(e.value)) }, !v && h('option', { value: '' }, 'Escolha'), [...Array(100 - from)].map((_, i) => h('option', { value: from + i, selected: from + i === v }, String(from + i)))); return h('label', null, l, e) }
    const span = h('div', { className: 'dois' }), range = () => span.replaceChildren(ages(F.range[0], v => { F.range = [v, Math.max(v, F.range[1])]; range() }, 'De (idade)'), ages(F.range[1], v => F.range[1] = v, 'Até', F.range[0])); F.range = [Math.max(18, F.range[0]), Math.max(18, F.range[1])]; range()
    const city = h('select', { onchange: e => { const c = CITIES[e.target.value]; if (c) { F.city = c[0]; F.geo = C.center(C.geohash(c[1], c[2])); F.gps = false; here.textContent = '' } } })
    const here = h('p', { className: 'quieto pequeno', role: 'status' }, F.gps ? `Usando sua localização: ${F.city}.` : '')
    const cities = () => city.replaceChildren(h('option', { value: '' }, 'Escolha'), ...CITIES.map((c, i) => h('option', { value: i, selected: c[0] === F.city }, c[0]))); cities()
    const who = h('div'), first = () => who.replaceChildren(...(F.gender === 'm' && F.seek.includes('h') ? [h('h3', null, 'Quando der par com um homem'), chips([[false, 'Eu começo'], [true, 'Pode me escrever primeiro']], v => !!F.open === v, v => F.open = v), h('p', { className: 'quieto pequeno' }, 'Se você começa, ele só consegue escrever depois da sua primeira mensagem. Dá para mudar quando quiser, e vale para os próximos pares.')] : [])); first()
    return wrap(h('h1', null, 'Sobre você'),
      h('label', null, 'Como quer ser chamado', h('input', { value: F.name, maxLength: 30, autocomplete: 'off', oninput: e => F.name = e.target.value }), h('small', null, 'Um apelido basta. Não use o nome completo.')),
      ages(F.age, v => F.age = v, 'Idade'), h('h3', null, 'Você é'), chips(Object.entries(C.GENDERS), v => F.gender === v, v => { F.gender = v; first() }),
      h('h3', null, 'Quer conhecer'), chips(Object.entries(C.GENDERS), v => F.seek.includes(v), v => { F.seek = F.seek.includes(v) ? F.seek.filter(x => x !== v) : [...F.seek, v]; first() }), who,
      span,
      h('h3', null, 'Onde você está'), btn('Usar minha localização', async e => { e.target.disabled = true; try { const w = await locate(); F.geo = w.geo; F.city = w.city; F.gps = true; city.value = ''; here.textContent = `Localização usada: ${w.city}. O app guarda só um quadro de uns 5 km, nunca o ponto exato.` } catch { toast('Localização não liberada. Escolha a cidade na lista.') } e.target.disabled = false }, 'leve'), here,
      h('label', null, 'Ou escolha a cidade', city), h('label', null, 'Mostrar pessoas', radius(F.km, k => F.km = k)),
      foot(() => !F.name.trim() ? 'Escreva como quer ser chamado.' : !F.age ? 'Escolha sua idade.' : F.age < 18 ? 'Este app é só para maiores de 18 anos.' : !Number.isInteger(F.age) || F.age > 110 ? 'Confira a idade.' : !F.gender || !F.seek.length ? 'Diga quem você é e quem quer conhecer.' : !(F.range[0] >= 18 && F.range[1] >= F.range[0]) ? 'Confira a faixa de idade.' : !F.geo ? 'Use sua localização ou escolha a cidade.' : ''))
  }
  const q = CORE[step - 1]
  if (q) {
    const w = F.wants[q.id] ??= { ok: [], must: false }, o = q.o.map((t, i) => [i, t])
    return wrap(h('h1', null, q.t), chips(o, v => F.answers[q.id] === v, v => F.answers[q.id] === v ? delete F.answers[q.id] : F.answers[q.id] = v),
      h('h3', null, 'E na outra pessoa, o que você aceita?'), chips(o, v => w.ok.includes(v), v => w.ok = w.ok.includes(v) ? w.ok.filter(x => x !== v) : [...w.ok, v]),
      h('p', { className: 'quieto pequeno' }, 'Sem marcar nada, tanto faz. Esta parte fica só no seu celular.'),
      h('label', { className: 'liga' }, h('input', { type: 'checkbox', checked: w.must, onchange: e => w.must = e.target.checked }), 'Indispensável: não me mostre quem não atende'), foot(() => ''))
  }
  if (step === CORE.length + 1) {
    const prev = h('div', { className: 'previa' }), add = btn('Escolher fotos', () => file.click(), 'leve')
    const show = () => { prev.replaceChildren(...F.pics.map((d, i) => h('figure', null, h('img', { src: d, alt: `Sua foto ${i + 1}` }), h('button', { type: 'button', className: 'link', onclick: () => { F.pics.splice(i, 1); show() } }, 'Tirar'), i ? h('button', { type: 'button', className: 'link', onclick: () => { F.pics.unshift(...F.pics.splice(i, 1)); show() } }, 'Pôr em 1º') : h('span', null, 'Principal')))); add.hidden = F.pics.length >= C.MAX_PHOTOS; add.textContent = F.pics.length ? 'Escolher mais fotos' : 'Escolher fotos' }
    const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => { const L = [...file.files]; file.value = ''; let bad = 0
      for (const f of L.slice(0, C.MAX_PHOTOS - F.pics.length)) try { const d = await shrink(f, C.PHOTO_MAX, [1080, 900, 720, 600, 480, 360]); if (!F.pics.includes(d)) F.pics.push(d) } catch { bad++ }
      show(); if (bad) toast('Uma ou mais fotos não puderam ser usadas.'); else if (L.length && F.pics.length >= C.MAX_PHOTOS) toast(`O limite é de ${C.MAX_PHOTOS} fotos.`) } }); show()
    return wrap(h('h1', null, 'Nas suas palavras'), h('p', null, 'Complete ao menos uma. É daqui que as conversas começam.'),
      Object.entries(C.PROMPTS).map(([k, t]) => h('label', null, t + '…', h('textarea', { rows: 2, maxLength: 160, value: F.prompts[k] ?? '', oninput: e => F.prompts[k] = e.target.value }))),
      h('h3', null, 'Fotos'), h('p', null, `Até ${C.MAX_PHOTOS}, e são opcionais. Use só fotos suas. Qualquer pessoa no app vê e pode copiar; se preferir, mande só na conversa.`), prev, file, add,
      foot(() => Object.values(F.prompts).some(x => x.trim()) ? '' : 'Complete ao menos uma frase.'))
  }
  const ok = h('input', { type: 'checkbox' })
  const b = btn('Publicar perfil', async () => {
    if (!ok.checked) return toast('Marque que você leu e concorda.')
    b.disabled = true; const old = S, first = !S.me
    S = { ...S, sk: S.sk || C.bytesToHex(C.generateSecretKey()), group: C.NET, me: C.cleanProfile({ ...F, photos: F.pics.map(C.photoHash) }), pics: F.pics, wants: F.wants, geo: F.geo, km: F.km, gps: F.gps, gpsAt: Date.now(), day: null }
    try { if (!net) { sk = C.hexToBytes(S.sk); pk = C.getPublicKey(sk); net = relayNet(S.relays) } gk = C.groupKey(C.NET)
      b.textContent = 'Publicando…'; await publishMe(); toast('Perfil publicado'); S.dirty = true; if (first) { await start(); interview() } else go('hoje') }
    catch { S = old; if (first) { net?.close?.(); net = null } b.disabled = false; b.textContent = 'Publicar perfil'; toast('Não deu para publicar. Confira a internet e tente de novo.') } })
  wrap(h('h1', null, 'Quem vê o quê'),
    h('h3', null, 'Qualquer pessoa que use o app'), h('ul', { className: 'cuidados' }, ['Apelido, idade, gênero e quem você quer conhecer', 'Cidade e distância aproximada, nunca o ponto exato', 'Suas respostas, suas frases e as fotos, se colocou'].map(x => h('li', null, x))),
    h('h3', null, 'Só você sabe'), h('ul', { className: 'cuidados' }, ['O que você aceita ou não na outra pessoa', 'Suas curtidas e o que achou dos encontros', 'Sua localização exata, que o app não guarda'].map(x => h('li', null, x))),
    h('h3', null, 'Só o par consegue ler'), h('ul', { className: 'cuidados' }, ['Bilhetes e mensagens'].map(x => h('li', null, x))),
    h('p', null, 'Quem você quer conhecer pode revelar sua orientação sexual. Se isso for um risco para você, não publique.'),
    h('p', null, 'A rede é aberta e ninguém confere a identidade das pessoas. A câmera só estima a idade, e quem quiser burlar pode conseguir. Quem vê seu perfil também pode copiá-lo.'),
    h('label', { className: 'liga' }, ok, 'Tenho 18 anos ou mais, li e concordo em publicar essas informações'),
    h('div', { className: 'acoes' }, btn('Voltar', () => draw(step - 1), 'leve'), b))
}

// ---------- Só adultos ----------
const spread = async () => { const url = location.href.split(/[?#]/)[0], text = `Correio Elegante: encontros de graça, sem anúncio e sem plano pago. Só para maiores de 18 anos. ${url}`
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Link copiado') } } catch (e) { if (e.name !== 'AbortError') sheet(h('h2', null, 'Copie e envie'), h('p', null, text)) } }
const MAX_TRIES = 4
function askAge(then, note) {
  S.tries = S.tries.filter(t => Date.now() - t < 864e5); const left = MAX_TRIES - S.tries.length
  paint(h('main', null, h('h1', null, 'Só para maiores de 18 anos'), note && h('p', { className: 'nota', role: 'alert' }, note),
    left > 0 ? [h('p', null, 'Antes de entrar, a câmera estima sua idade pelo rosto. Leva uns 20 segundos e é de graça.'),
      h('ul', { className: 'cuidados' }, ['Tudo acontece dentro do seu celular. Nenhuma imagem é guardada nem enviada.', 'A estimativa erra alguns anos. Para não deixar passar adolescentes, por enquanto só entra quem aparenta 25 anos ou mais.', 'Fique em um lugar claro, sem óculos escuros nem boné.'].map(x => h('li', null, x))),
      btn('Autorizar e abrir a câmera', () => camera(then))] : h('p', null, 'Você já tentou várias vezes hoje. Tente de novo amanhã.'),
    !S.me && btn('Voltar', welcome, 'leve')))
}
async function camera(then) {
  const video = h('video', { muted: true, playsInline: true, autoplay: true }), say = h('p', { className: 'grande', role: 'status' }, 'Preparando…'); video.setAttribute('playsinline', ''); let on = true, cam
  const end = () => { on = false; cam?.getTracks().forEach(t => t.stop()); video.srcObject = null }, quit = note => { end(); askAge(then, note) }
  paint(h('main', null, h('h1', null, 'Sua idade'), video, say, btn('Cancelar', () => quit(), 'leve')))
  try { cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false }) } catch { return quit('A câmera não foi liberada. No iPhone, veja em Ajustes > Safari > Câmera.') }
  if (!on) return end()
  try {
    video.srcObject = cam; await video.play(); const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, ''), I = await import(base + 'idade.js'); await I.load(base + 'modelo')
    const r = await I.check(video, t => { if (say.textContent !== t) say.textContent = t }, () => on); if (!on) return
    end(); if (r === 'ok') { S.adult = Date.now(); S.tries = []; save(); toast('Tudo certo'); return then() }
    if (r === 'nao') { S.tries.push(Date.now()); save(); return askAge(then, 'Não deu para confirmar que você é adulto. A estimativa pode errar com pouca luz; se você tem mais de 18, tente em um lugar mais claro.') }
    askAge(then, 'Não conseguimos ver seu rosto direito. Tente com mais luz e o celular na altura dos olhos.')
  } catch (e) { console.warn(e); if (on) quit('Não deu para carregar a conferência. Confira a internet e tente de novo.') }
}
// Recolhe o que versões anteriores deixaram: perfis abertos (até a 0.4) e redes por convite (0.5 e 0.6).
async function leaveOldNet() {
  const old = S.group, key = C.hexToBytes(S.sk)
  if (S.pub) { const n = relayNet(S.relays), t = Math.floor(Date.now() / 1000), off = (d, more = []) => n.publish(C.sign({ kind: C.KIND, created_at: t, content: '', tags: [['d', d], ...more] }, key))
    try { if (old) { const k = C.groupKey(old); await n.publish(C.blankEvent(key, k, S.geo)); for (let i = 0; i < (S.picPub?.n ?? 0); i++) await n.publish(C.photoEvent(key, i, '', k)) }
      else { await off(C.APP, [['t', C.APP]]); for (let i = 0; i < 6; i++) await off(`${C.APP}-foto-${i}`) } } catch { return } finally { n.close() } }
  S.group = C.NET; S.pub = 0; S.picPub = null; S.day = null; if (S.geo) S.geo = C.center(C.geohash(...S.geo)); save()
}

// ---------- Entrada ----------
// ---------- Instalar como app ----------
let installer = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e })
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
const canInstall = () => !self.SO_DEMO && !demo && !installed() && (location.protocol === 'https:' || location.hostname === '127.0.0.1')
async function install(then) {
  if (installer) { const e = installer; installer = null; e.prompt(); if ((await e.userChoice).outcome === 'accepted') toast('Instalando. Abra pelo ícone na tela de início.'); return }
  const passos = iphone() ? ['Abra este endereço no Safari.', 'Toque em Compartilhar, o quadrado com a seta para cima. Se não aparecer, toque em ⋯ e depois em Compartilhar.', 'Escolha “Adicionar à Tela de Início” e toque em Adicionar.', 'Feche o Safari e abra pelo ícone novo.']
    : ['Abra este endereço no Chrome.', 'Toque no menu ⋮, no alto da tela.', 'Escolha “Instalar app” ou “Adicionar à tela inicial”.', 'Abra pelo ícone novo.']
  const d = sheet(h('h2', null, 'Instalar como app'), h('p', null, 'É grátis e não passa por loja.'), h('ol', { className: 'cuidados' }, passos.map(x => h('li', null, x))),
    iphone() && h('p', { className: 'nota' }, S.me ? 'No iPhone, o app instalado começa vazio. Antes, guarde uma cópia do seu perfil aqui em Meu perfil e recupere lá com “Já tenho uma cópia”.' : 'No iPhone, instale antes de criar o perfil: o que você preenche no Safari não passa para o app.'),
    then && btn('Continuar sem instalar', () => { d.close(); then() }, 'leve'), btn('Fechar', () => d.close(), 'leve'))
}
// ---------- Mudança de endereço (o navegador guarda os dados por endereço, então eles não vão sozinhos) ----------
const CASA = 'https://meucorreioelegante.github.io/', mudou = () => location.hostname === 'costabcassio.github.io' || self.TESTE_MUDOU
const novaCasa = () => h('a', { className: 'btn', href: CASA, style: 'text-align:center;text-decoration:none' }, 'Abrir o novo endereço')
const avisoMudou = () => { const d = sheet(h('h2', null, 'O app mudou de endereço'), h('p', null, 'Seu perfil está guardado aqui e não vai sozinho. Para levar:'),
  h('ol', { className: 'cuidados' }, ['Toque em “Guardar cópia” e crie uma senha.', 'Abra o novo endereço e instale o app.', 'No app novo, toque em “Já tenho uma cópia do meu perfil”.', 'Não apague o perfil por aqui: isso o tira da rede nos dois endereços.'].map(x => h('li', null, x))),
  btn('Guardar cópia', () => { d.close(); backup() }), novaCasa(), btn('Agora não', () => d.close(), 'leve')) }
function welcome() {
  if (mudou()) return paint(h('main', null, h('h1', null, 'O app mudou de endereço'), h('p', null, 'O Correio Elegante agora fica em meucorreioelegante.github.io.'), novaCasa()))
  paint(h('main', { className: 'capa' }, h('div', { className: 'varal' }, [...'abcdefg'].map((_, i) => h('i', { className: COLORS[i % 4] }))),
    h('h1', null, 'Correio Elegante'), h('p', { className: 'grande' }, 'Você manda um bilhete. A pessoa só descobre se também mandar um para você.'),
    h('p', null, 'Sete pessoas por dia, todas perto de você, sugeridas por uma IA que aprende com você no próprio celular. Sem anúncio, sem plano pago e sem empresa guardando suas conversas.'),
    !self.SO_DEMO && btn('Criar meu perfil', () => { const go = () => S.adult ? form(0) : askAge(() => form(0)); canInstall() && iphone() ? install(go) : go() }), canInstall() && btn('Instalar como app', () => install(), 'leve'), btn('Ver demonstração', async e => { e.target.disabled = true; e.target.textContent = 'Preparando…'; demo = true; S = { ...fresh(), sk: C.bytesToHex(C.generateSecretKey()), me: DEMO_ME, wants: DEMO_WANTS, geo: [-22.91, -43.2], group: 'demo' }; await start() }, self.SO_DEMO ? '' : 'leve'),
    self.SO_DEMO ? h('p', { className: 'quieto pequeno' }, 'Versão de demonstração: as pessoas são inventadas e nada fica salvo.') : h('button', { type: 'button', className: 'link', onclick: restore }, 'Já tenho uma cópia do meu perfil')))
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && net && S.me) { listen(); follow().catch(() => {}) } })
if (location.protocol === 'https:' && 'serviceWorker' in navigator && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').catch(() => {})
S = load(); if (S.sk && S.me) { if (mudou()) document.body.prepend(h('div', { className: 'nota faixa' }, h('p', null, 'O app mudou de endereço. Leve seu perfil para o novo.'), btn('Como levar', avisoMudou))); start() } else welcome()
