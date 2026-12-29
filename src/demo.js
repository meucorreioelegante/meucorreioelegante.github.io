// Rede de faz de conta: pessoas inventadas, com chaves reais, usando o mesmo protocolo.
import * as C from './core.js'
import { memoryNet } from './net.js'
const P = (name, age, gender, a, prompts, likes = true) => ({ name, age, gender, seek: ['m', 'h', 'nb'], range: [18, 99], city: 'Rio de Janeiro',
  answers: Object.fromEntries(C.QUESTIONS.map((q, i) => [q.id, a[i]]).filter(x => x[1] != null)), prompts, likes, photos: [] })
const PEOPLE = [
  P('Lívia', 33, 'm', [0, 0, 0, 0, 1, 1, 0, 1, 1, 0], { domingo: 'feira cedo, pastel e a tarde inteira sem relógio.', ganha: 'pergunta e espera a resposta.' }),
  P('Teo', 36, 'h', [0, 0, 4, 0, 1, 0, 1, 1, 0, 0], { horas: 'vinil arranhado e por que o lado B é sempre melhor.', domingo: 'panela no fogo desde as dez.' }),
  P('Rosa', 41, 'm', [1, 2, 3, 0, 1, 2, 0, 2, 2, 1], { ganha: 'dança mal e dança assim mesmo.', horas: 'trilhas e as roubadas que elas rendem.' }, false),
  P('Ariel', 29, 'nb', [0, 2, 1, 0, 0, 1, 0, 1, 1, 0], { domingo: 'cinema de rua e pipoca doce.', horas: 'plantas que eu juro que não estão morrendo.' }),
  P('Caio', 38, 'h', [0, 0, 2, 1, 1, 1, 0, 1, 1, 0], { domingo: 'bola com meu filho e almoço atrasado.', ganha: 'ri das próprias piadas.' }, false),
  P('Nina', 35, 'm', [0, 0, 0, 0, 1, 0, 1, 1, 1, 0], { horas: 'casas antigas e as histórias dos donos.', ganha: 'cumpre o que combina, até no pequeno.' }),
  P('Bento', 31, 'h', [2, 1, 1, 2, 2, 2, 2, 2, 2, 2], { horas: 'festival, estrada e barraca que não abre.' }, false),
  P('Dora', 44, 'm', [0, 0, 3, 0, 0, 1, 0, 2, 0, 1], { domingo: 'mar antes das oito.', ganha: 'sabe ficar em silêncio junto.' }),
  P('Iuri', 34, 'h', [1, 0, 4, 0, 1, 1, 0, 1, 1, 0], { ganha: 'pede a sobremesa para dividir.', horas: 'mapas de metrô de cidades em que nunca fui.' }),
]
const REPLIES = ['Oi! Fiquei feliz com o seu bilhete. O que te fez parar no meu perfil?', 'Haha, essa eu não esperava. E você, como é um domingo bom por aí?',
  'Gostei disso. Prefiro conversar ao vivo, na verdade. Topa um café num lugar movimentado?', 'Combinado! (Esta é uma pessoa inventada da demonstração.)']

PEOPLE[0].open = PEOPLE[5].open = true   // Lívia e Nina deixam o outro começar; Dora prefere começar
export const DEMO_ME = { name: 'Você', age: 35, gender: 'h', seek: ['m', 'h', 'nb'], range: [25, 50], city: 'Rio de Janeiro', photos: [],
  answers: { busca: 0, relacao: 0, filhos: 0, cigarro: 0, bebida: 1, ritmo: 1, conflito: 0, tempo: 1, dinheiro: 1, bichos: 0 }, prompts: { domingo: 'café demorado e praia no fim da tarde.' } }
export const DEMO_WANTS = { busca: { ok: [0, 1], must: false }, filhos: { ok: [0, 2, 4], must: false }, cigarro: { ok: [0, 1], must: true }, conflito: { ok: [0, 1], must: false }, bichos: { ok: [0], must: false } }

export async function demoNet(myPk, me, gk) {
  let k = 0
  const net = memoryNet()
  const spots = [[0, 0], [.05, -.08], [.02, .06], [-.03, -.1], [.09, -.02], [.01, -.04], [.12, -.15], [.06, .02], [.03, -.12]]
  for (const p of PEOPLE) {
    const [y, x] = spots[k], geo = C.geohash(-22.95 + y, -43.2 + x)
    C.BANK.forEach((q, i) => { p.answers[q.id] = (k * 7 + i * 3 + (k * i) % 5) % q.o.length }); k++
    const sk = C.generateSecretKey(), pk = C.getPublicKey(sk), ck = C.pairKey(sk, myPk)
    await net.publish(C.sign(await C.mine(C.profileTemplate(p, geo, pk, gk), C.POW_BITS), sk))
    if (!p.likes) continue
    await net.publish(C.likeEvent(sk, myPk))
    // entre mulher e homem, ela escreve primeiro
    if (C.lead(me, p) === 'outro') net.subscribe({ kinds: [C.KIND], '#d': [C.likeTag(ck, myPk)] }, () => setTimeout(() => net.publish(C.chatEvent(sk, myPk, { k: 'texto', x: 'Oi! Gostei do que você escreveu sobre domingo.' })), 2500))
    let n = 0; const seen = new Set()
    net.subscribe({ kinds: [C.KIND], '#t': [C.chatTag(ck)] }, ev => {
      const m = C.readChat(ev, ck, pk, myPk)
      if (!m || m.f !== myPk || m.k === 'fim' || seen.has(m.id)) return
      seen.add(m.id)
      const back = (k, x) => setTimeout(() => net.publish(C.chatEvent(sk, myPk, { k, x })), 900)
      if (m.k === 'olhar') return back('olhar', JSON.stringify({ ritmo: 2, humor: 0 }))
      if (m.k === 'par') return m.x === 'convite' && back('par', 'sim')
      if (m.k === 'convite') return back('resposta', 'sim')
      if (m.k === 'resposta') return
      if (m.k === 'encontro') return m.x === 'sim' && back('encontro', 'sim')
      const x = REPLIES[Math.min(n++, REPLIES.length - 1)]
      setTimeout(() => net.publish(C.chatEvent(sk, myPk, { k: 'texto', x })), 1300)
    })
  }
  return net
}
