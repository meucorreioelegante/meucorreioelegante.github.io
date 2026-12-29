// Rede neural de afinidade: treina e roda no celular, em JavaScript puro.
//
//   eu ------> torre A (tanh) --u--.
//                                   [u, v, u*v] -> camada oculta -> 3 previsões
//   a pessoa -> torre B (tanh) --v--'      curtir | conversar bem | querer ver de novo
//
// A previsão parte do que a pessoa declarou (prior) e a rede aprende a CORREÇÃO. Sem dados, a correção é zero.
// São 3 redes com inícios diferentes: quando elas discordam, o app sabe que não sabe.
import { ALL, compare } from './core.js'

export const MODEL_V = 'm1'
const OFF = {}; let n = 0
for (const q of ALL) { OFF[q.id] = n; n += q.o.length }
const D = n + 2, E = 12, H = 16, K = 3                  // entradas, torre, oculta, saídas
const iA = 0, iB = D * E, iH = 2 * D * E, ibH = iH + 3 * E * H, iO = ibH + H, ibO = iO + H * K
export const SIZE = ibO + K, NETS = 3
const HEAD = [.25, .3, .45], LOSS = [1, 1.5, 3]         // o encontro pesa mais do que a curtida

function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const gauss = r => Math.sqrt(-2 * Math.log(Math.min(1, r() + 1e-12))) * Math.cos(2 * Math.PI * r())
// Mesmo início em todos os celulares: sem isso, a média entre aparelhos não faria sentido.
const INIT = [...Array(NETS)].map((_, k) => { const r = rng(1000 + k), w = new Float32Array(SIZE)
  for (let i = 0; i < iH; i++) w[i] = gauss(r) * .3
  for (let i = iH; i < ibH; i++) w[i] = gauss(r) * .25
  return w })
export const freshNets = () => INIT.map(w => w.slice())

// Entradas como lista esparsa [posição, valor]
export function encode(p) {
  const x = [[n, (p.age - 38) / 12], [n + 1, 1]]
  // soft: probabilidades quando o que a pessoa disse e o que se percebeu não coincidem
  for (const q of ALL) { const s = p.soft?.[q.id], a = p.answers[q.id]; if (s) s.forEach((v, i) => x.push([OFF[q.id] + i, v])); else if (a !== undefined) x.push([OFF[q.id] + a, 1]) }
  return x
}
const prior = (wants, p) => 3 * (compare(wants, p).rate - .5)
const sig = x => 1 / (1 + Math.exp(-x))

function forward(w, a, b, pr) {
  const u = new Float32Array(E), v = new Float32Array(E), z = new Float32Array(3 * E), h = new Float32Array(H), o = new Float32Array(K)
  for (const [i, x] of a) for (let e = 0; e < E; e++) u[e] += w[iA + i * E + e] * x
  for (const [i, x] of b) for (let e = 0; e < E; e++) v[e] += w[iB + i * E + e] * x
  for (let e = 0; e < E; e++) { u[e] = Math.tanh(u[e]); v[e] = Math.tanh(v[e]); z[e] = u[e]; z[E + e] = v[e]; z[2 * E + e] = u[e] * v[e] }
  for (let j = 0; j < H; j++) { let s = w[ibH + j]; for (let i = 0; i < 3 * E; i++) s += w[iH + j * 3 * E + i] * z[i]; h[j] = Math.tanh(s) }
  for (let k = 0; k < K; k++) { let s = w[ibO + k] + pr; for (let j = 0; j < H; j++) s += w[iO + k * H + j] * h[j]; o[k] = sig(s) }
  return { u, v, z, h, o }
}
export function gradient(w, a, b, pr, y, g, weight = 1) {
  const { u, v, z, h, o } = forward(w, a, b, pr), dh = new Float32Array(H), dz = new Float32Array(3 * E)
  let loss = 0
  for (let k = 0; k < K; k++) { if (y[k] == null) continue
    const d = (o[k] - y[k]) * LOSS[k] * weight; loss -= weight * LOSS[k] * (y[k] * Math.log(o[k] + 1e-7) + (1 - y[k]) * Math.log(1 - o[k] + 1e-7))
    g[ibO + k] += d; for (let j = 0; j < H; j++) { g[iO + k * H + j] += d * h[j]; dh[j] += d * w[iO + k * H + j] } }
  for (let j = 0; j < H; j++) { const d = dh[j] * (1 - h[j] * h[j]); g[ibH + j] += d; for (let i = 0; i < 3 * E; i++) { g[iH + j * 3 * E + i] += d * z[i]; dz[i] += d * w[iH + j * 3 * E + i] } }
  for (let e = 0; e < E; e++) {
    const du = (dz[e] + dz[2 * E + e] * v[e]) * (1 - u[e] * u[e]), dv = (dz[E + e] + dz[2 * E + e] * u[e]) * (1 - v[e] * v[e])
    for (const [i, x] of a) g[iA + i * E + e] += du * x
    for (const [i, x] of b) g[iB + i * E + e] += dv * x
  }
  return loss
}

// log: [{ p: {age, answers}, y: [curtiu, conversou, quer rever] }], null = ainda não sei
export async function train(me, wants, log, anchor, { epochs = 30, lr = .01, pull = .02, pause = true } = {}) {
  const a = encode(me), rows = log.map(r => [encode(r.p), prior(wants, r.p), r.y, r.w ?? 1]), out = []
  for (let k = 0; k < NETS; k++) {
    const base = anchor[k], w = base.slice(), m = new Float32Array(SIZE), s = new Float32Array(SIZE), r = rng(7 + k); let t = 0
    for (let ep = 0; rows.length && ep < epochs; ep++) {
      const ord = rows.map(x => [r(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1])
      for (let i = 0; i < ord.length; i += 8) {
        const g = new Float32Array(SIZE), B = ord.slice(i, i + 8); for (const [b, pr, y, k] of B) gradient(w, a, b, pr, y, g, k)
        t++; const c1 = 1 - .9 ** t, c2 = 1 - .999 ** t
        for (let j = 0; j < SIZE; j++) { const d = g[j] / B.length + pull * (w[j] - base[j]); m[j] = .9 * m[j] + .1 * d; s[j] = .999 * s[j] + .001 * d * d; w[j] -= lr * (m[j] / c1) / (Math.sqrt(s[j] / c2) + 1e-6) }
      }
      if (pause && ep % 5 === 4) await new Promise(r => setTimeout(r))
    }
    out.push(w)
  }
  return out
}
export function loss(nets, me, wants, log) {
  const a = encode(me), g = new Float32Array(SIZE); let s = 0
  for (const w of nets) for (const r of log) s += gradient(w, a, encode(r.p), prior(wants, r.p), r.y, g, r.w ?? 1)
  return s / (nets.length * log.length || 1)
}

const mean3 = (nets, a, b, pr) => { const v = nets.map(w => { const { o } = forward(w, a, b, pr); return o[0] * HEAD[0] + o[1] * HEAD[1] + o[2] * HEAD[2] })
  const m = v.reduce((x, y) => x + y) / v.length; return { m, s: Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) } }
// Dois lados: o que o MEU modelo prevê para mim e o que o modelo coletivo prevê para a outra pessoa sobre mim.
export function affinity(M, me, wants, p) {
  const a = encode(me), b = encode(p), mine = mean3(M.local, a, b, prior(wants, p)), theirs = M.peers ? mean3(M.anchor, b, a, 0).m : .5
  return { score: Math.sqrt(mine.m * theirs), mine: mine.m, theirs, doubt: mine.s }
}
// Quais respostas da pessoa mais empurraram a previsão: tira uma por vez e mede a queda.
export function reasons(M, me, wants, p, k = 2) {
  const a = encode(me), pr = prior(wants, p), full = mean3(M.local, a, encode(p), pr).m
  return Object.keys(p.answers).map(id => { const { [id]: _, ...rest } = p.answers; return [id, full - mean3(M.local, a, encode({ ...p, answers: rest }), pr).m] })
    .filter(x => x[1] > .012).sort((x, y) => y[1] - x[1]).slice(0, k).map(x => x[0])
}
// Melhores previsões + 1 aposta em quem as redes mais discordam (é assim que ela aprende algo novo).
export function rank(M, me, wants, ok, n) {
  const L = ok.map(x => ({ ...x, f: affinity(M, me, wants, x.p) })).sort((a, b) => b.f.score - a.f.score || a.r - b.r)
  if (L.length <= n) return L.map(x => x.p)
  const rest = L.slice(n - 1).sort((a, b) => (b.f.score + 2 * b.f.doubt) - (a.f.score + 2 * a.f.doubt) || a.r - b.r)
  return [...L.slice(0, n - 1), rest[0]].map(x => x.p)
}
// Entrevista: a próxima pergunta é a que mais separa as pessoas disponíveis e mais mexe na previsão.
export function nextQuestion(M, me, people, done) {
  const pool = people.slice(0, 40); let best = null
  for (const q of ALL) {
    if (done.has(q.id)) continue
    const c = q.o.map(() => .5); for (const p of people) if (p.answers[q.id] !== undefined) c[p.answers[q.id]]++
    const t = c.reduce((a, b) => a + b), split = -c.reduce((s, x) => s + x / t * Math.log(x / t), 0) / Math.log(c.length)
    let moves = 0
    for (const p of pool) { const v = q.o.map((_, i) => mean3(M.local, encode({ ...me, answers: { ...me.answers, [q.id]: i } }), encode(p), 0).m); moves += Math.max(...v) - Math.min(...v) }
    moves = pool.length ? moves / pool.length : 0
    const value = split * (.25 + 4 * moves)
    if (!best || value > best.value) best = { q, value, why: moves > .08 ? 'move' : people.length >= 5 && split > .85 ? 'divide' : '' }
  }
  return best
}

// ---------- Aprendizado coletivo: só os números da rede viajam ----------
const CLIP = 6, NOISE = .02
const norm = d => Math.sqrt(d.reduce((s, x) => s + x * x, 0))
export function pack(nets, noise = NOISE, rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) {
  return nets.map((w, k) => {
    const d = w.map((x, i) => x - INIT[k][i]), c = Math.min(1, CLIP / (norm(d) || 1))
    for (let i = 0; i < SIZE; i++) d[i] = d[i] * c + noise * gauss(rand)
    let mx = 1e-6; for (const x of d) mx = Math.max(mx, Math.abs(x))
    let s = ''; for (const x of d) s += String.fromCharCode(Math.round(x / mx * 127) + 128)
    return { m: Number(mx.toPrecision(5)), d: btoa(s) }
  })
}
export function unpack(v) {
  if (!Array.isArray(v) || v.length !== NETS) return null
  const out = []
  for (const x of v) {
    if (!(x?.m > 0 && x.m < 10) || typeof x.d !== 'string' || x.d.length > SIZE * 1.4) return null
    let s; try { s = atob(x.d) } catch { return null }
    if (s.length !== SIZE) return null
    const d = new Float32Array(SIZE); for (let i = 0; i < SIZE; i++) d[i] = (s.charCodeAt(i) - 128) / 127 * x.m
    const c = Math.min(1, CLIP * 1.4 / (norm(d) || 1)); for (let i = 0; i < SIZE; i++) d[i] *= c
    out.push(d)
  }
  return out
}
export const MIN_PEERS = 8
// Média aparada: descarta os 20% mais altos e mais baixos de cada número, para um sabotador sozinho não mandar em nada.
export function merge(peers) {
  if (peers.length < MIN_PEERS) return null
  const cut = Math.floor(peers.length * .2)
  return INIT.map((w0, k) => { const w = w0.slice(), col = new Float32Array(peers.length)
    for (let i = 0; i < SIZE; i++) { for (let p = 0; p < peers.length; p++) col[p] = peers[p][k][i]; col.sort(); let s = 0; for (let p = cut; p < peers.length - cut; p++) s += col[p]; w[i] += s / (peers.length - 2 * cut) }
    return w })
}
// Só adota o modelo coletivo se ele não piorar as previsões sobre o que esta pessoa já viveu.
export const better = (cand, cur, me, wants, log) => log.length < 10 || loss(cand, me, wants, log) <= loss(cur, me, wants, log) * 1.02
