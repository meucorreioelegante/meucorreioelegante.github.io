import test from 'node:test'; import assert from 'node:assert/strict'; import * as G from '../src/gap.js'; import { ALL } from '../src/core.js'
const L = (v, n) => Object.fromEntries([...Array(n)].map((_, i) => ['p' + i, { ritmo: { v } }]))
test('percepção só aparece com 3 pessoas e não atropela a palavra da pessoa', () => {
  assert.deepEqual(G.views({ ritmo: 0 }, L(2, 2)), {}); assert.ok(G.views({ ritmo: 0 }, L(2, 3)).ritmo.gap)
  assert.ok(!G.views({ ritmo: 0 }, { ...L(2, 1), b: { ritmo: { v: 0 } }, c: { ritmo: { v: 1 } } }).ritmo.gap)
  assert.ok(!G.views({ ritmo: 0 }, L(2, 4), { ritmo: 1 }).ritmo.gap)
})
test('percepção recebida é validada', () => { assert.equal(G.cleanLook('x'), null); assert.equal(G.cleanLook('{"filhos":1,"ritmo":9}'), null); assert.equal(G.cleanLook('null'), null); assert.deepEqual(G.cleanLook('{"ritmo":1,"filhos":0}'), { ritmo: 1 }) })
test('encontro fora do padrão', () => { const d = [0, 0, .5].map((y, i) => ({ pk: 'a' + i, y })); assert.equal(G.unusual(d, { pk: 'z', y: 1 }), 'melhor'); assert.equal(G.unusual(d, { pk: 'z', y: 0 }), null); assert.equal(G.unusual(d.slice(1), { pk: 'z', y: 1 }), null) })
test('contradição: diz que quer X e se dá melhor com Y', () => {
  const log = [...Array(24)].map((_, i) => ({ p: { answers: { ritmo: i % 2 ? 2 : 0 } }, y: [i % 2 ? 1 : 0, null, null] }))
  const c = G.contradictions(log, { ritmo: { ok: [0] } }).map(x => x.type); assert.ok(c.includes('gosta do que não pediu') && c.includes('não gosta do que pediu'))
})
