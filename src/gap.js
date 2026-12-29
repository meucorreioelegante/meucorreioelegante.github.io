// Três olhares: o que a pessoa DIZ, o que ela FAZ (escolhas e encontros) e o que os outros PERCEBEM.
// Tudo é calculado no celular da própria pessoa.
import { ALL } from './core.js'
const Q = Object.fromEntries(ALL.map(q => [q.id, q]))

// Só comportamento observável no encontro, sem nota e sem tema íntimo.
export const LOOKS = ['ritmo', 'humor', 'atraso', 'novo', 'carinho', 'mensagem', 'festa', 'decisao', 'viagem', 'horario', 'casa', 'cultura', 'espaco', 'conflito', 'diaRuim', 'bichos']
export const MIN_PEOPLE = 3
// Próximas 3 perguntas sobre a pessoa: as que ainda não respondi sobre ela.
export const looksFor = (known = {}) => LOOKS.filter(id => !(id in known)).slice(0, 3).map(id => Q[id])
export function cleanLook(text) {
  try { const o = JSON.parse(text), a = {}; for (const id of LOOKS) if (Number.isInteger(o?.[id]) && Q[id].o[o[id]]) a[id] = o[id]
    return Object.keys(a).length ? a : null } catch { return null }
}
// Junta o que a pessoa disse com o que perceberam. looks: { chaveDaPessoa: { idPergunta: { v } } }
// A própria palavra vale 2 percepções; se ela já respondeu "não sou assim", vale 6.
export function views(said, looks, denied = {}) {
  const out = {}
  for (const id of LOOKS) {
    const q = Q[id], c = q.o.map(() => .34); let n = 0
    for (const l of Object.values(looks)) if (l[id]) { c[l[id].v]++; n++ }
    if (n < MIN_PEOPLE) continue                       // nunca revela o que uma ou duas pessoas disseram
    if (said[id] !== undefined) c[said[id]] += denied[id] ? 6 : 2
    const t = c.reduce((a, b) => a + b), p = c.map(x => x / t), top = p.indexOf(Math.max(...p))
    out[id] = { p, n, top, gap: said[id] !== undefined && top !== said[id] && p[top] >= .5 && !denied[id] }
  }
  return out
}
// O que as minhas escolhas mostram: em que opção meu interesse foge da média, com folga para não ver padrão em acaso.
const SIGNAL = [.4, .8, 2]
export function lived(log) {
  const rows = log.map(r => { let s = 0, w = 0; r.y.forEach((y, k) => { if (y != null) { const e = SIGNAL[k] * (r.w ?? 1); s += e * y; w += e } }); return w && { p: r.p, y: s / w, w } }).filter(Boolean)
  const found = []; if (rows.length < 16) return found
  const tw = rows.reduce((s, r) => s + r.w, 0), mu = rows.reduce((s, r) => s + r.w * r.y, 0) / tw, V = rows.reduce((s, r) => s + r.w * (r.y - mu) ** 2, 0) / tw
  for (const q of ALL) q.o.forEach((_, i) => {
    const A = rows.filter(r => r.p.answers[q.id] === i), B = rows.filter(r => r.p.answers[q.id] !== undefined && r.p.answers[q.id] !== i)
    if (A.length < 8 || B.length < 8) return
    const st = L => { const w = L.reduce((s, r) => s + r.w, 0); return { m: L.reduce((s, r) => s + r.w * r.y, 0) / w, ne: w * w / L.reduce((s, r) => s + r.w * r.w, 0) } }
    const a = st(A), b = st(B), d = a.m - b.m, z = d / Math.sqrt((V + .02) * (1 / a.ne + 1 / b.ne))
    if (Math.abs(z) > 3.6 && Math.abs(d) > .3) found.push({ id: q.id, i, d, z, n: A.length })
  })
  return found.sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
}
// Compara o vivido com o que a pessoa disse que aceita.
export function contradictions(log, wants) {
  return lived(log).map(f => { const ok = wants[f.id]?.ok ?? []; return { ...f, type: !ok.length ? 'descoberta' : f.d > 0 && !ok.includes(f.i) ? 'gosta do que não pediu' : f.d < 0 && ok.includes(f.i) ? 'não gosta do que pediu' : 'confirma' } })
}
// Encontro muito diferente dos outros DESTA pessoa. Precisa de histórico: 3 encontros com outras pessoas.
export function unusual(dates, cur) {
  const last = new Map(); for (const d of dates) if (d.pk !== cur.pk) last.set(d.pk, d.y)
  const v = [...last.values()]; if (v.length < 3) return null
  const m = v.reduce((a, b) => a + b) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length)
  return Math.abs(cur.y - m) >= .6 && sd <= .35 ? (cur.y > m ? 'melhor' : 'pior') : null
}
// O que esta pessoa tem que as outras do histórico quase não tinham: candidatas a explicar a surpresa.
export function novelty(cur, others, k = 2) {
  return Object.entries(cur.answers).map(([id, i]) => { const L = others.filter(o => o.answers[id] !== undefined); return [id, L.length >= 3 ? L.filter(o => o.answers[id] === i).length / L.length : 1] })
    .filter(x => x[1] <= .25).sort((a, b) => a[1] - b[1]).slice(0, k).map(x => x[0])
}
// Peso do encontro no treino conforme a explicação da pessoa.
export const WHY = [['A pessoa era diferente de quem costumo conhecer', 1.6], ['O lugar ou o momento pesou', .4], ['Eu não estava no meu normal', .3], ['Não sei dizer', 1]]
