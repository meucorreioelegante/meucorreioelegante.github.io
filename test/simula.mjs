// Mundo inventado para saber se a rede APRENDE. Não prova nada sobre pessoas reais.
// Gosto verdadeiro = parte declarada + padrão oculto comum a todos + gosto pessoal que ninguém declarou + acaso.
import * as M from '../src/model.js'; import { ALL, QUESTIONS, compare } from '../src/core.js'
let seed = 5; const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const G = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R())
const N = 160, one = p => { const v = new Float32Array(M.SIZE > 0 ? 200 : 0); for (const [i, x] of M.encode(p)) v[i] = x; return v }
const person = () => ({ age: 25 + R() * 25 | 0, answers: Object.fromEntries(ALL.map(q => [q.id, R() * q.o.length | 0])) })
const F = [...Array(4)].map(() => [[...Array(200)].map(G), [...Array(200)].map(G)]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const P = [...Array(N)].map(() => { const p = person(); return { ...p, v: one(p), own: [...Array(200)].map(G), wants: Object.fromEntries(QUESTIONS.slice(0, 5).map(q => [q.id, { ok: q.o.map((_, i) => i).filter(() => R() < .5) }])) } })
const U = (a, b) => 1.6 * (compare(a.wants, b).rate - .5) + F.reduce((s, [f, g]) => s + Math.tanh(dot(f, a.v) / 4) * Math.tanh(dot(g, b.v) / 4), 0) * .9 + dot(a.own, b.v) / 6
const yes = x => +(R() < 1 / (1 + Math.exp(-2 * x)))
const event = (a, b) => { const u = U(a, b), l = yes(u + .5 * G()); return { p: b, y: [l, l && R() < .5 ? yes(u) : null, l && R() < .25 ? yes(u) : null] } }
const auc = (s, t) => { let g = 0, c = 0; for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) if (t[i] > t[j]) { c++; g += s[i] > s[j] ? 1 : s[i] === s[j] ? .5 : 0 } return g / c }
const test = a => { const o = [...Array(60)].map(() => person()).map(p => ({ ...p, v: one(p) })); return [o, o.map(b => U(a, b))] }
const T = P.map(test), avg = f => { let s = 0; for (let i = 0; i < 60; i++) s += f(i); return (s / 60).toFixed(3) }
const pred = (nets, i) => auc(T[i][0].map(p => M.affinity({ local: nets, anchor: nets, peers: 0 }, P[i], P[i].wants, p).mine), T[i][1])
const res = [['só o declarado', avg(i => auc(T[i][0].map(p => compare(P[i].wants, p).rate), T[i][1]))]]
for (const n of [10, 40, 120]) {
  const logs = P.map(a => [...Array(n)].map(() => { let b; do b = P[R() * N | 0]; while (b === a); return event(a, b) }))
  let anchor = M.freshNets(), loc = await Promise.all(P.map((a, i) => M.train(a, a.wants, logs[i], anchor, { pause: false })))
  res.push([`${n} sinais, sozinho`, avg(i => pred(loc[i], i))])
  for (let r = 0; r < 4; r++) { const c = M.merge(loc.map(w => M.unpack(M.pack(w, .02, R)))); anchor = c; loc = await Promise.all(P.map((a, i) => M.train(a, a.wants, logs[i], anchor, { pause: false }))) }
  res.push([`${n} sinais, com a rede`, avg(i => pred(loc[i], i)), 'pessoa nova, 0 sinais: ' + avg(i => pred(anchor, i))])
}
console.log('Acerto ao comparar duas pessoas (0,5 = moeda; 1 = perfeito)'); for (const r of res) console.log(r.join(' | '))
