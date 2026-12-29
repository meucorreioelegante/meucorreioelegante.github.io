// 1) Os olhares acham a diferença entre dizer e ser?  2) Quantas "descobertas" são puro acaso?  3) Grupos ajudam quem acabou de chegar?
import * as G from '../src/gap.js'; import * as M from '../src/model.js'; import { ALL } from '../src/core.js'
let seed = 11; const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const pick = q => R() * q.o.length | 0, wrong = (q, v) => { let x; do x = pick(q); while (x === v); return x }, f = x => (100 * x).toFixed(0) + '%'
const ids = G.LOOKS, Q = Object.fromEntries(ALL.map(q => [q.id, q]))
console.log('1) 30% das respostas ditas não batem com o jeito real; cada pessoa percebe certo em 70% das vezes')
for (const n of [3, 5, 8, 12]) { let hit = 0, gaps = 0, fa = 0, same = 0, before = 0, after = 0, t = 0
  for (let r = 0; r < 1500; r++) for (const id of ids.slice(0, 5)) { const q = Q[id], real = pick(q), lie = R() < .3, said = lie ? wrong(q, real) : real, looks = {}
    for (let k = 0; k < n; k++) looks[k] = { [id]: { v: R() < .7 ? real : wrong(q, real) } }
    const v = G.views({ [id]: said }, looks)[id]; if (lie) { gaps++; hit += v.gap && v.top === real } else { same++; fa += v.gap }
    t++; before += said === real; after += v.top === real }
  console.log(`  ${n} pessoas: acha ${f(hit / gaps)} das diferenças, alarme falso ${f(fa / same)}; retrato certo passa de ${f(before / t)} para ${f(after / t)}`) }
console.log('2) Pessoa que escolhe ao acaso: chance de o app inventar um padrão')
for (const n of [20, 40, 100, 200]) { let bad = 0; for (let r = 0; r < 500; r++) { const log = [...Array(n)].map(() => ({ p: { answers: Object.fromEntries(ALL.map(q => [q.id, pick(q)])) }, y: [+(R() < .4), null, null] })); bad += G.lived(log).length > 0 } console.log(`  ${n} avaliações: ${f(bad / 500)}`) }
for (const n of [30, 60, 120]) { let ok = 0; for (let r = 0; r < 300; r++) { const log = [...Array(n)].map(() => { const a = Object.fromEntries(ALL.map(q => [q.id, pick(q)])); return { p: { answers: a }, y: [+(R() < (a.humor === 0 ? .85 : .25)), null, null] } }); ok += G.lived(log).some(x => x.id === 'humor' && x.i === 0) } console.log(`  gosto forte e real, ${n} avaliações: achou em ${f(ok / 300)}`) }
if (process.argv[2] === 'curta') process.exit()
console.log('3) Quem chegou agora, sem nenhuma avaliação (0,5 = moeda)')
const g = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R()), D = new Map(); let off = 0; for (const q of ALL) q.o.forEach((_, i) => D.set(q.id + i, off++))
const vec = p => { const v = new Float32Array(off); for (const id in p.answers) v[D.get(id + p.answers[id])] = 1; return v }, dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
const auc = (s, t) => { let a = 0, c = 0; for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) if (t[i] > t[j]) { c++; a += s[i] > s[j] ? 1 : s[i] === s[j] ? .5 : 0 } return a / c }
for (const types of [true, false]) {
  const T = [...Array(5)].map(() => ({ a: ALL.map(pick), w: [...Array(off)].map(g) })), W = [...Array(4)].map(() => [[...Array(off)].map(g), [...Array(off)].map(g)])
  const person = () => { const k = R() * 5 | 0, p = { age: 25 + R() * 25 | 0, answers: Object.fromEntries(ALL.map((q, i) => [q.id, types && R() < .55 ? T[k].a[i] : pick(q)])) }; return { ...p, k, v: vec(p), own: [...Array(off)].map(g) } }
  const U = (a, b) => (types ? dot(T[a.k].w, b.v) / 4 : W.reduce((s, [x, y]) => s + Math.tanh(dot(x, a.v) / 4) * Math.tanh(dot(y, b.v) / 4), 0)) + dot(a.own, b.v) / 6
  const P = [...Array(120)].map(person), logs = P.map(a => [...Array(40)].map(() => { const b = P[R() * P.length | 0]; return { p: b, y: [+(R() < 1 / (1 + Math.exp(-2 * U(a, b)))), null, null] } }))
  let anchor = M.freshNets(); for (let r = 0; r < 4; r++) { const loc = []; for (let i = 0; i < P.length; i++) loc.push(await M.train(P[i], {}, logs[i], anchor, { pause: false })); anchor = M.merge(loc.map(w => M.unpack(M.pack(w, .02, R)))) }
  // grupos flexíveis pelas respostas; cada grupo tem um gosto médio por opção
  const soft = (v, C) => { const e = C.map(c => Math.exp((2 * dot(v, c) - dot(c, c)) * 1.2)), t = e.reduce((a, b) => a + b); return e.map(x => x / t) }
  const cluster = K => { let C = P.slice(0, K).map(p => p.v.slice()); for (let it = 0; it < 25; it++) { const r = P.map(p => soft(p.v, C)); C = C.map((_, k) => { const c = new Float32Array(off); let t = 1e-6; P.forEach((p, i) => { t += r[i][k]; p.v.forEach((x, j) => c[j] += r[i][k] * x) }); return c.map(x => x / t) }) }
    const r = P.map(p => soft(p.v, C)), lift = C.map((_, k) => { const s = new Float32Array(off), n = new Float32Array(off).fill(20); let ys = 0, yn = 1e-6; logs.forEach((L, i) => L.forEach(e => { ys += r[i][k] * e.y[0]; yn += r[i][k] })); const m = ys / yn; logs.forEach((L, i) => L.forEach(e => e.p.v.forEach((x, j) => { if (x) { s[j] += r[i][k] * (e.y[0] - m); n[j] += r[i][k] } }))); return s.map((x, j) => x / n[j]) })
    return (a, b) => soft(a.v, C).reduce((s, w, k) => s + w * dot(lift[k], b.v), 0) }
  const c5 = cluster(5), c1 = cluster(1), news = [...Array(80)].map(() => { const a = person(), c = [...Array(50)].map(person); return [a, c, c.map(b => U(a, b))] }), net = (a, b) => M.affinity({ local: anchor, anchor, peers: 0 }, a, {}, b).mine
  const m = s => (news.reduce((t, [a, c, u]) => t + auc(c.map(b => s(a, b)), u), 0) / news.length).toFixed(3)
  console.log(`  ${types ? 'Mundo COM tipos de pessoas' : 'Mundo SEM tipos'}: média geral ${m(c1)} | 5 grupos ${m(c5)} | rede coletiva ${m(net)} | rede + grupos ${m((a, b) => (net(a, b) - .5) * 4 + c5(a, b))}`)
}
