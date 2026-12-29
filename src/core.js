// Núcleo: perguntas, filtros, ordenação e protocolo. Não toca na tela nem na rede.
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import * as nip44 from 'nostr-tools/nip44'
import { getPow } from 'nostr-tools/nip13'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { scrypt } from '@noble/hashes/scrypt.js'
import { bytesToHex, hexToBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js'
export { generateSecretKey, getPublicKey, bytesToHex, hexToBytes }

export const APP = 'correio-elegante-v1'
export const KIND = 30078            // evento "de aplicativo" do Nostr (NIP-78)
export const POW_BITS = 14           // custo de criar perfil: encarece robôs em massa
export const PER_DAY = 7
export const MAX_TALKS = 5
const DAY = 86400
const now = () => Math.floor(Date.now() / 1000)

export const GENDERS = { m: 'Mulher', h: 'Homem', nb: 'Não binária' }
// Quem começa a conversa. Entre mulher e homem, quem decide é ela. Nos outros pares, os dois por igual.
// Cada mulher escolhe: "eu começo" (padrão) ou "pode me escrever primeiro" (open), e então qualquer um começa.
export const lead = (me, p) => {
  if (me.gender === 'm' && p.gender === 'h') return me.open ? 'ambos' : 'eu'
  if (me.gender === 'h' && p.gender === 'm') return p.open ? 'ambos' : 'outro'
  return 'ambos'
}
export const PROMPTS = {
  domingo: 'Um domingo bom tem',
  horas: 'Falo por horas sobre',
  ganha: 'Me ganha quem',
}
export const QUESTIONS = [
  { id: 'busca', t: 'O que você procura agora?', s: 'O que procura', o: ['Namoro sério', 'Ver no que dá', 'Algo leve', 'Amizade primeiro'] },
  { id: 'relacao', t: 'Que tipo de relação combina com você?', s: 'Tipo de relação', o: ['Monogâmica', 'Aberta', 'A combinar'] },
  { id: 'filhos', t: 'E filhos?', s: 'Filhos', o: ['Quero ter', 'Não quero', 'Já tenho, quero mais', 'Já tenho, não quero mais', 'Ainda não sei'] },
  { id: 'cigarro', t: 'Você fuma?', s: 'Cigarro', o: ['Não', 'De vez em quando', 'Sim'] },
  { id: 'bebida', t: 'Você bebe?', s: 'Bebida', o: ['Não', 'Socialmente', 'Com frequência'] },
  { id: 'ritmo', t: 'Seu fim de semana é mais…', s: 'Fim de semana', o: ['Em casa', 'Meio a meio', 'Na rua'] },
  { id: 'conflito', t: 'Quando dá briga, você…', s: 'Na hora da briga', o: ['Conversa na hora', 'Precisa de um tempo', 'Prefere evitar'] },
  { id: 'tempo', t: 'Quanto tempo junto é bom?', s: 'Tempo junto', o: ['Quase todo dia', 'Algumas vezes na semana', 'Mais no fim de semana'] },
  { id: 'dinheiro', t: 'Com dinheiro, você…', s: 'Dinheiro', o: ['Guarda', 'Equilibra', 'Vive o hoje'] },
  { id: 'bichos', t: 'Bichos em casa?', s: 'Bichos', o: ['Amo', 'Tanto faz', 'Prefiro sem'] },
]
// Banco da entrevista. Situações do dia a dia; nada de saúde, religião ou política, porque a resposta pode ficar pública.
// A ordem e as opções definem as entradas da rede neural: acrescente só no fim e mude MODEL_V.
export const BANK = [
  { id: 'atraso', t: 'O par atrasou 30 minutos e avisou em cima da hora. Você…', s: 'Com atraso', o: ['Nem liga', 'Fala na boa', 'Fica chateado'] },
  { id: 'viagem', t: 'Viagem de quatro dias. Como você vai?', s: 'Viagem', o: ['Tudo planejado', 'Só o básico', 'Decide lá'] },
  { id: 'mensagem', t: 'Mensagens durante o dia:', s: 'Mensagens', o: ['Várias', 'Uma ou outra', 'Só para combinar'] },
  { id: 'diaRuim', t: 'Depois de um dia ruim, o que ajuda mais?', s: 'Dia ruim', o: ['Conversar', 'Colo em silêncio', 'Ficar um pouco só'] },
  { id: 'carinho', t: 'Como você mais demonstra carinho?', s: 'Carinho', o: ['Palavras', 'Toque', 'Fazendo algo pela pessoa', 'Tempo junto'] },
  { id: 'festa', t: 'Festa onde você só conhece uma pessoa:', s: 'Em festa', o: ['Faz amigos', 'Fica com quem conhece', 'Prefere não ir'] },
  { id: 'decisao', t: 'Decisão importante: você vai mais por…', s: 'Decisões', o: ['Razão', 'Intuição', 'Conselho de gente próxima'] },
  { id: 'novo', t: 'No restaurante, você pede…', s: 'No restaurante', o: ['O de sempre', 'Algo novo'] },
  { id: 'humor', t: 'Seu humor é mais…', s: 'Humor', o: ['Bobo', 'Irônico', 'Seco', 'Mais sério'] },
  { id: 'casa', t: 'Louça na pia à noite:', s: 'Casa', o: ['Lava antes de dormir', 'Amanhã resolve'] },
  { id: 'horario', t: 'Você funciona melhor…', s: 'Horário', o: ['De manhã', 'De noite'] },
  { id: 'trabalho', t: 'Trabalho, hoje, na sua vida:', s: 'Trabalho', o: ['É prioridade', 'Divide espaço', 'Paga as contas'] },
  { id: 'familia', t: 'Família no fim de semana:', s: 'Família', o: ['Sempre que dá', 'De vez em quando', 'Raramente'] },
  { id: 'corpo', t: 'Atividade física:', s: 'Atividade física', o: ['Faz parte da rotina', 'Vai e volta', 'Não é comigo'] },
  { id: 'lugar', t: 'Mudaria de cidade por um relacionamento?', s: 'Mudar de cidade', o: ['Mudaria', 'Dependeria', 'Não mudaria'] },
  { id: 'cultura', t: 'Noite livre em casa:', s: 'Noite livre', o: ['Filme ou série', 'Livro', 'Jogo', 'Música'] },
  { id: 'desculpa', t: 'Depois de uma discussão, quem procura primeiro?', s: 'Depois da briga', o: ['Eu, logo', 'Eu, depois de um tempo', 'Espero a pessoa'] },
  { id: 'surpresa', t: 'Surpresa no meio da semana:', s: 'Surpresas', o: ['Adoro', 'Prefiro combinar antes'] },
  { id: 'espaco', t: 'Morando junto, ter um tempo só seu é…', s: 'Tempo só seu', o: ['Essencial', 'Bom às vezes', 'Pouco importante'] },
  { id: 'futuro', t: 'Daqui a cinco anos, você se vê…', s: 'Em cinco anos', o: ['Com raízes num lugar', 'Rodando o mundo', 'Ainda descobrindo'] },
]
export const ALL = [...QUESTIONS, ...BANK]

// ---------- Localização (geohash de 5 letras: um quadro de uns 5 x 5 km) ----------
// O ponto exato nunca é guardado nem enviado: só o centro do quadro. É o que permite medir distância sem entregar o endereço.
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz'
export function geohash(lat, lon, n = 5) {
  let a = [-90, 90], o = [-180, 180], even = true, bit = 0, ch = 0, s = ''
  while (s.length < n) {
    const r = even ? o : a, v = even ? lon : lat, mid = (r[0] + r[1]) / 2
    ch = ch * 2 + (v >= mid ? 1 : 0)
    r[v >= mid ? 0 : 1] = mid
    even = !even
    if (++bit === 5) { s += B32[ch]; bit = ch = 0 }
  }
  return s
}
export function center(hash) {
  let a = [-90, 90], o = [-180, 180], even = true
  for (const c of hash) for (let b = 4; b >= 0; b--) { const r = even ? o : a; r[(B32.indexOf(c) >> b) & 1 ? 0 : 1] = (r[0] + r[1]) / 2; even = !even }
  return [(a[0] + a[1]) / 2, (o[0] + o[1]) / 2]
}
export function distance([a, b], [c, d]) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
// Quadros de 4 letras (~39 x 20 km) que cobrem o raio: o pedido aos mensageiros já vai só com a região certa.
export function cells(geo, km) {
  const out = new Set(), y = Math.ceil(km / 19) + 1, x = Math.ceil(km / (39 * Math.max(.2, Math.cos(geo[0] * Math.PI / 180)))) + 1
  for (let i = -y; i <= y; i++) for (let j = -x; j <= x; j++) out.add(geohash(Math.max(-89, Math.min(89, geo[0] + i * 180 / 1024)), geo[1] + j * 360 / 1024, 4))
  return [...out].filter(c => distance(geo, center(c)) <= km + 25)
}
export const RADIUS = [5, 10, 25, 50, 100, 0]            // km; 0 = qualquer distância

// ---------- Rede ----------
// Uma rede só, aberta. O nome dela gera os endereços e a cifra dos perfis. Como está no código, a cifra NÃO é segredo:
// serve só para os perfis não ficarem legíveis para quem vasculha os mensageiros sem procurar pelo app.
export const NET = 'correio-elegante-aberto-1'
export const groupKey = name => hmac(sha256, utf8ToBytes(APP + '|grupo'), utf8ToBytes(name))
const tagOf = (gk, s) => bytesToHex(hmac(sha256, gk, utf8ToBytes(s)))

// ---------- Perfil ----------
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
export const PHOTO_MAX = 40000, MAX_PHOTOS = 6      // cifrada, a foto cresce; os mensageiros costumam recusar eventos acima de 64 KB
export const isPhoto = v => typeof v === 'string' && v.length <= PHOTO_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)

// Tudo que vem da rede é tratado como não confiável.
export function cleanProfile(p) {
  if (!p || typeof p !== 'object') return null
  const age = Number(p.age), g = p.gender
  const seek = Array.isArray(p.seek) ? p.seek.filter(x => Object.hasOwn(GENDERS, x)) : []
  const range = Array.isArray(p.range) ? p.range.map(Number) : []
  if (!str(p.name, 30) || !Number.isInteger(age) || age < 18 || age > 110) return null
  if (typeof g !== 'string' || !Object.hasOwn(GENDERS, g) || !seek.length || range.length !== 2 || range.some(n => !Number.isFinite(n))) return null
  const answers = {}, prompts = {}
  for (const q of ALL) { const a = p.answers?.[q.id]; if (Number.isInteger(a) && q.o[a]) answers[q.id] = a }
  for (const k in PROMPTS) { const t = str(p.prompts?.[k], 160); if (t) prompts[k] = t }
  return { name: str(p.name, 30), age, gender: g, seek: [...new Set(seek)], range: [Math.max(18, range[0]), Math.max(18, range[1])],
    open: g === 'm' && p.open === true, city: str(p.city, 40), answers, prompts,
    photos: Array.isArray(p.photos) ? [...new Set(p.photos.filter(x => /^[0-9a-f]{64}$/.test(x)))].slice(0, MAX_PHOTOS) : [], }
}
export const photoHash = p => (p ? bytesToHex(sha256(utf8ToBytes(p))) : '')
// Cada foto é um evento separado. O perfil leva só o resumo criptográfico delas, então ninguém troca uma foto sem o perfil notar.
const photoTag = (gk, i) => tagOf(gk, 'foto|' + i)
export function photoEvent(sk, i, data, gk) {
  const t = now(); return finalizeEvent({ kind: KIND, created_at: t, content: data && nip44.encrypt(data, gk), tags: [['d', photoTag(gk, i)], ...(data ? [['expiration', String(t + 30 * DAY)]] : [])] }, sk)
}
export const photoFilter = (pk, gk) => ({ kinds: [KIND], authors: [pk], '#d': [...Array(MAX_PHOTOS)].map((_, i) => photoTag(gk, i)) })
export const readPhoto = (ev, gk) => { try { if (!ev.content || !verifyEvent(ev)) return ''; const d = nip44.decrypt(ev.content, gk); return isPhoto(d) ? d : '' } catch { return '' } }

export function profileTemplate(profile, geo, pubkey, gk) {
  const t = now(), tag = tagOf(gk, 'perfil')
  return { pubkey, kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify({ ...cleanProfile(profile), geo }), gk), tags: [['d', tag], ['t', tag], ['g', tagOf(gk, 'g|' + geo.slice(0, 4))], ['expiration', String(t + 30 * DAY)]] }
}
// Prova de trabalho em fatias, para não travar a tela do celular.
export async function mine(tpl, bits, onTick) {
  const ev = { ...tpl, tags: [...tpl.tags, ['nonce', '0', String(bits)]] }
  const tag = ev.tags.at(-1)
  for (let n = 1; ; n++) {
    tag[1] = String(n)
    const id = bytesToHex(sha256(utf8ToBytes(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))))
    if (getPow(id) >= bits) return ev
    if (n % 400 === 0) { onTick?.(n); await new Promise(r => setTimeout(r)) }
  }
}
export const sign = (tpl, sk) => finalizeEvent(tpl, sk)

// Perfil recolhido (pausado, apagado ou de quem saiu do grupo): vale mais do que uma cópia antiga em outro mensageiro.
export const blankEvent = (sk, gk, geo) => finalizeEvent({ kind: KIND, created_at: now(), content: '', tags: [['d', tagOf(gk, 'perfil')], ['t', tagOf(gk, 'perfil')], ['g', tagOf(gk, 'g|' + geohash(...geo, 4))]] }, sk)
export const isBlank = (ev, gk) => ev.kind === KIND && ev.content === '' && ev.tags.some(t => t[0] === 'd' && t[1] === tagOf(gk, 'perfil')) && verifyEvent(ev)
export const profileFilter = (gk, geo, km) => ({ kinds: [KIND], '#t': [tagOf(gk, 'perfil')], ...(km ? { '#g': cells(geo, km).map(c => tagOf(gk, 'g|' + c)) } : {}), limit: 500 })
export function readProfile(ev, gk) {
  try {
    if (ev.kind !== KIND || !verifyEvent(ev) || getPow(ev.id) < POW_BITS || ev.content.length > 20000) return null
    if (!ev.tags.some(t => t[0] === 'd' && t[1] === tagOf(gk, 'perfil'))) return null
    if (ev.created_at < now() - 30 * DAY || ev.created_at > now() + 600) return null
    const o = JSON.parse(nip44.decrypt(ev.content, gk)), p = cleanProfile(o)
    return p && { ...p, geo: /^[0-9b-hjkmnp-z]{5}$/.test(o.geo) ? o.geo : '', pk: ev.pubkey, at: ev.created_at }
  } catch { return null }
}

// ---------- Quem aparece, e em que ordem ----------
export const suits = (me, p) =>
  me.seek.includes(p.gender) && p.seek.includes(me.gender) &&
  p.age >= me.range[0] && p.age <= me.range[1] && me.age >= p.range[0] && me.age <= p.range[1]

// wants: { idPergunta: { ok: [índices aceitos], must: bool } }. Fica só no celular.
export function compare(wants, p) {
  const met = [], unmet = [], unknown = []
  let blocked = false
  for (const q of QUESTIONS) {
    const w = wants[q.id]
    if (!w?.ok?.length) continue
    const a = p.answers[q.id]
    if (a === undefined) { unknown.push(q.id); if (w.must) blocked = true }
    else if (w.ok.includes(a)) met.push(q.id)
    else { unmet.push(q.id); if (w.must) blocked = true }
  }
  const total = met.length + unmet.length + unknown.length
  return { met, unmet, unknown, total, blocked, rate: total ? met.length / total : 0.5 }
}
const daily = (pk, day) => parseInt(bytesToHex(sha256(utf8ToBytes(pk + day))).slice(0, 8), 16)

// Melhores do dia + 1 surpresa. Popularidade não entra na conta, de propósito.
export function eligible(me, wants, people, skip, day) {
  return people.filter(p => !skip.has(p.pk) && suits(me, p)).map(p => ({ p, c: compare(wants, p), r: daily(p.pk, day) })).filter(x => !x.c.blocked)
}
export function pickToday(me, wants, people, skip, day, n = PER_DAY) {
  const ok = people.filter(p => !skip.has(p.pk) && suits(me, p))
    .map(p => ({ p, c: compare(wants, p), r: daily(p.pk, day) })).filter(x => !x.c.blocked)
  ok.sort((a, b) => b.c.rate - a.c.rate || a.r - b.r)
  if (ok.length <= n) return ok.map(x => x.p)
  const best = ok.slice(0, n - 1), rest = ok.slice(n - 1).sort((a, b) => a.r - b.r)
  return [...best, rest[0]].map(x => x.p)
}

// ---------- Bilhetes: só o par consegue calcular o endereço ----------
const label = (ck, s) => bytesToHex(hmac(sha256, ck, utf8ToBytes(APP + '|' + s)))
export const pairKey = (sk, otherPk) => nip44.getConversationKey(sk, otherPk)
export const likeTag = (ck, fromPk) => label(ck, 'bilhete|' + fromPk)
export const chatTag = ck => label(ck, 'conversa')

export function likeEvent(sk, otherPk) {
  const ck = pairKey(sk, otherPk), me = getPublicKey(sk), t = now()
  return finalizeEvent({ kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify({ f: me }), ck),
    tags: [['d', likeTag(ck, me)], ['expiration', String(t + 60 * DAY)]] }, generateSecretKey())
}
export function readLike(ev, ck, fromPk) {
  try { return verifyEvent(ev) && JSON.parse(nip44.decrypt(ev.content, ck)).f === fromPk } catch { return false }
}
// msg: { k: 'texto'|'foto'|'fim'|'olhar'|'par'|'encontro', x: string }
export function chatEvent(sk, otherPk, msg) {
  const ck = pairKey(sk, otherPk), t = now()
  return finalizeEvent({ kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify({ f: getPublicKey(sk), at: Date.now(), ...msg }), ck),
    tags: [['d', bytesToHex(randomBytes(16))], ['t', chatTag(ck)], ['expiration', String(t + 60 * DAY)]] }, generateSecretKey())
}
export function readChat(ev, ck, a, b) {
  try {
    if (!verifyEvent(ev)) return null
    const m = JSON.parse(nip44.decrypt(ev.content, ck))
    if ((m.f !== a && m.f !== b) || !['texto', 'foto', 'fim', 'olhar', 'par', 'encontro', 'convite', 'resposta'].includes(m.k) || !Number.isFinite(m.at)) return null
    if (m.k === 'foto' && !isPhoto(m.x)) return null
    return { id: ev.id, f: m.f, k: m.k, at: Math.min(m.at, Date.now()), x: m.k === 'foto' ? m.x : str(m.x, 1000) }
  } catch { return null }
}

// ---------- Cópia de segurança com senha ----------
const derive = (pw, salt) => scrypt(utf8ToBytes(pw.normalize('NFKC')), salt, { N: 2 ** 15, r: 8, p: 1, dkLen: 32 })
export function seal(obj, pw) {
  const salt = randomBytes(16)
  return JSON.stringify({ app: APP, salt: bytesToHex(salt), box: nip44.encrypt(JSON.stringify(obj), derive(pw, salt)) })
}
export function unseal(text, pw) {
  const f = JSON.parse(text)
  if (f.app !== APP) throw new Error('arquivo')
  return JSON.parse(nip44.decrypt(f.box, derive(pw, hexToBytes(f.salt))))
}

// ---------- Modelo coletivo ----------
const MODEL_TAG = APP + '-modelo-m1'
export const modelFilter = { kinds: [KIND], '#t': [MODEL_TAG], limit: 200 }
export async function modelEvent(packed) {
  const sk = generateSecretKey(), t = now()
  return finalizeEvent(await mine({ pubkey: getPublicKey(sk), kind: KIND, created_at: t, content: JSON.stringify(packed), tags: [['d', bytesToHex(randomBytes(16))], ['t', MODEL_TAG], ['expiration', String(t + 21 * DAY)]] }, POW_BITS), sk)
}
export function readModel(ev) { try { return verifyEvent(ev) && getPow(ev.id) >= POW_BITS && ev.created_at > now() - 21 * DAY && ev.content.length < 30000 ? JSON.parse(ev.content) : null } catch { return null } }
