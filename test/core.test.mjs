import test from 'node:test'; import assert from 'node:assert/strict'
import * as C from '../src/core.js'
const base = { name: 'Ana', age: 30, gender: 'm', seek: ['h'], range: [25, 40], city: 'X', answers: { cigarro: 0 }, prompts: { domingo: 'sol' }, photos: [] }
const him = { ...base, name: 'Zé', gender: 'h', seek: ['m'] }
const G = C.groupKey('rede de teste')
const K = () => { const sk = C.generateSecretKey(); return { sk, pk: C.getPublicKey(sk) } }
test('geohash confere com o valor de referência', () => { assert.equal(C.geohash(57.64911, 10.40744, 6), 'u4pruy') })
test('perfil: ida e volta, e recusa menor, robô sem custo e adulteração', async () => {
  const a = K(), ev = C.sign(await C.mine(C.profileTemplate(base, '75cmd', a.pk, G), C.POW_BITS), a.sk)
  assert.equal(C.readProfile(ev, G).name, 'Ana'); assert.equal(C.readProfile(ev, G).geo, '75cmd')
  assert.equal(C.readProfile({ ...JSON.parse(JSON.stringify(ev)), created_at: ev.created_at - 1 }, G), null)
  assert.equal(C.cleanProfile({ ...base, age: 17 }), null)
  assert.equal(C.cleanProfile({ ...base, gender: 'constructor' }), null)
  assert.deepEqual(C.cleanProfile({ ...base, photos: ['https://espiao/x.jpg', 'a'.repeat(64), 'a'.repeat(64)] }).photos, ['a'.repeat(64)])
  assert.equal(C.isPhoto('https://espiao/x.jpg'), false)
})
test('filtro é dos dois lados', () => {
  assert.ok(C.suits(base, him)); assert.ok(!C.suits(base, { ...him, seek: ['h'] })); assert.ok(!C.suits(base, { ...him, range: [35, 50] }))
})
test('indispensável elimina; o resto só ordena; no máximo 7', () => {
  const ppl = [...Array(20)].map((_, i) => ({ ...him, pk: 'p' + i, answers: { cigarro: i % 2 ? 2 : 0 } }))
  const must = C.pickToday(base, { cigarro: { ok: [0], must: true } }, ppl, new Set(), 'd')
  assert.equal(must.length, 7); assert.ok(must.every(p => p.answers.cigarro === 0))
  assert.equal(C.pickToday(base, { cigarro: { ok: [0], must: false } }, ppl.slice(0, 5), new Set(['p0']), 'd').length, 4)
})
test('bilhete e conversa: o par lê, terceiros não, e o remetente não aparece', () => {
  const a = K(), b = K(), x = K(), ck = C.pairKey(a.sk, b.pk)
  assert.deepEqual(ck, C.pairKey(b.sk, a.pk))
  const l = C.likeEvent(a.sk, b.pk)
  assert.ok(C.readLike(l, C.pairKey(b.sk, a.pk), a.pk)); assert.ok(!C.readLike(l, C.pairKey(x.sk, a.pk), a.pk))
  const m = C.chatEvent(a.sk, b.pk, { k: 'texto', x: 'oi' })
  assert.equal(C.readChat(m, ck, a.pk, b.pk).x, 'oi'); assert.equal(C.readChat(m, C.pairKey(x.sk, a.pk), a.pk, x.pk), null)
  for (const e of [l, m]) { const s = JSON.stringify(e); assert.ok(!s.includes(a.pk) && !s.includes(b.pk)) }
})
test('cópia de segurança só abre com a senha', () => {
  const s = C.seal({ a: 1 }, 'senha-comprida'); assert.deepEqual(C.unseal(s, 'senha-comprida'), { a: 1 }); assert.throws(() => C.unseal(s, 'outra-senha'))
})


test('quem começa: ela decide; nos outros pares, qualquer um', () => {
  const m = { gender: 'm' }, mo = { gender: 'm', open: true }, h = { gender: 'h' }
  assert.deepEqual([C.lead(m, h), C.lead(h, m), C.lead(mo, h), C.lead(h, mo), C.lead(m, m), C.lead(h, h)], ['eu', 'outro', 'ambos', 'ambos', 'ambos', 'ambos'])
  assert.equal(C.cleanProfile({ ...base, open: true }).open, true); assert.equal(C.cleanProfile(base).open, false); assert.equal(C.cleanProfile({ ...him, open: true }).open, false)
})

test('grupo: sem o código não se lê perfil, foto, região nem o nome do app', async () => {
  const a = K(), other = C.groupKey('outra'), foto = 'data:image/jpeg;base64,' + 'QUFB'.repeat(9990), ev = C.sign(await C.mine(C.profileTemplate(base, '75cmd', a.pk, G), C.POW_BITS), a.sk), f = C.photoEvent(a.sk, 0, foto, G)
  assert.equal(C.readProfile(ev, other), null); assert.equal(C.readPhoto(f, other), ''); assert.equal(C.readPhoto(f, G), foto)
  for (const e of [ev, f]) { const t = JSON.stringify(e); for (const x of ['"Ana', '75cmd"', 'image/jpeg', C.APP]) assert.ok(!t.includes(x), x); assert.ok(t.length < 65536, String(t.length)) }
  assert.ok(C.isBlank(C.blankEvent(a.sk, G, [-22.9, -43.2]), G)); assert.ok(!C.isBlank(C.blankEvent(a.sk, G, [-22.9, -43.2]), other))
})
test('região: o filtro acha quem está no raio e deixa de fora quem está longe', async () => {
  const rio = [-22.9068, -43.1729], pet = [-22.5112, -43.1779], sp = [-23.55, -46.63]
  for (const [p, km, ok] of [[rio, 5, 1], [pet, 50, 1], [sp, 100, 0]]) { const e = C.profileTemplate(base, C.geohash(...p), K().pk, G), g = e.tags.find(t => t[0] === 'g')[1]; assert.equal(C.profileFilter(G, rio, km)['#g'].includes(g), !!ok) }
  for (let i = 0; i < 400; i++) { const o = [rio[0] + Math.random() * 2 - 1, rio[1] + Math.random() * 2 - 1], km = C.distance(rio, o); for (const r of [5, 25, 100]) if (km <= r) assert.ok(C.cells(rio, r).includes(C.geohash(...o, 4)), o + ' ' + r) }
  for (const g of [rio, [-33.7, -53.4], [2.8, -60.7]]) assert.ok(C.cells(g, 100).length <= 100, String(C.cells(g, 100).length)); assert.equal(C.profileFilter(G, rio, 0)['#g'], undefined)
})
test('distância: usa o centro do quadro e acerta com folga de poucos km', () => {
  const rio = [-22.9068, -43.1729], nit = [-22.8832, -43.1034], pet = [-22.5112, -43.1779], c = p => C.center(C.geohash(...p))
  assert.ok(C.distance(rio, c(rio)) < 4); assert.ok(Math.abs(C.distance(c(rio), c(nit)) - 7.6) < 5); assert.ok(Math.abs(C.distance(c(rio), c(pet)) - 44) < 5)
  assert.equal(C.geohash(...c(rio)), C.geohash(...rio))
})
