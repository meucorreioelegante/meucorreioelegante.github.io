import test from 'node:test'; import assert from 'node:assert/strict'
import * as M from '../src/model.js'; import { ALL } from '../src/core.js'
let z = 1; const R = () => (z = z * 16807 % 2147483647) / 2147483647
const P = () => ({ age: 30, answers: Object.fromEntries(ALL.map(q => [q.id, R() * q.o.length | 0])) }), me = P()
test('gradiente confere com diferença numérica', () => {
  const w = Float64Array.from(M.freshNets()[0], x => x + (R() - .5) * .4), a = M.encode(me), b = M.encode(P()), g = new Float64Array(M.SIZE), y = [1, 0, .5]; M.gradient(w, a, b, .3, y, g)
  const L = () => M.gradient(w, a, b, .3, y, new Float64Array(M.SIZE)); let n = 0
  for (let i = 0; i < M.SIZE; i += 7) { if (Math.abs(g[i]) < .02) continue; const o = w[i], e = 1e-2; w[i] = o + e; const u = L(); w[i] = o - e; const d = (u - L()) / 2 / e; w[i] = o; assert.ok(Math.abs(d - g[i]) < .02 + .05 * Math.abs(g[i]), `${i}: ${d} ${g[i]}`); n++ }
  assert.ok(n > 20)
})
test('sem dados, a rede não opina; com dados, aprende um gosto que ninguém declarou', async () => {
  const f = M.freshNets(), p = P(), M0 = { local: f, anchor: f, peers: 0 }; assert.ok(Math.abs(M.affinity(M0, me, {}, p).mine - .5) < 1e-6)
  const log = [...Array(40)].map(() => { const p = P(); return { p, y: [p.answers.humor === 0 ? 1 : 0, null, null] } }), local = await M.train(me, {}, log, f)
  const m = { local, anchor: f, peers: 0 }, q = { ...p, answers: { ...p.answers, humor: 0 } }, r = { ...p, answers: { ...p.answers, humor: 2 } }
  assert.ok(M.affinity(m, me, {}, q).mine > M.affinity(m, me, {}, r).mine + .05); assert.ok(M.reasons(m, me, {}, q).includes('humor'))
})
test('modelo coletivo: ida e volta, lixo recusado, sabotadores aparados', () => {
  const near = () => M.unpack(M.pack(M.freshNets().map(w => w.map(x => x + .01)), .001, R)), bad = () => M.unpack(M.pack(M.freshNets().map(w => w.map(() => 9)), 0, R))
  assert.equal(M.unpack([{ m: 1, d: 'x' }]), null); assert.equal(M.merge([near()]), null)
  const m = M.merge([...[...Array(8)].map(near), bad(), bad()]), f = M.freshNets(); let e = 0; m[0].forEach((x, i) => e = Math.max(e, Math.abs(x - f[0][i] - .01))); assert.ok(e < .02, String(e))
})
test('a entrevista não repete pergunta', () => { const done = new Set(); const m = { local: M.freshNets() }; for (;;) { const n = M.nextQuestion(m, me, [P(), P()], done); if (!n) break; assert.ok(!done.has(n.q.id)); done.add(n.q.id) } assert.equal(done.size, ALL.length) })
