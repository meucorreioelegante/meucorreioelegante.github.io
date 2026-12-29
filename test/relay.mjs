// Mensageiro mínimo para testes locais. Não usar em produção.
import { WebSocketServer } from 'ws'; import { matchFilters } from 'nostr-tools/filter'; import { verifyEvent } from 'nostr-tools/pure'
export function relay(port) {
  const db = new Map(), wss = new WebSocketServer({ port, host: '127.0.0.1' })
  wss.on('connection', ws => { ws.subs = new Map(); ws.on('message', d => {
    const [t, a, ...f] = JSON.parse(d)
    if (t === 'EVENT') { const ok = verifyEvent(a); if (ok) { db.set(a.kind + a.pubkey + (a.tags.find(x => x[0] === 'd')?.[1] ?? a.id), a); for (const c of wss.clients) for (const [id, g] of c.subs ?? []) if (matchFilters(g, a)) c.send(JSON.stringify(['EVENT', id, a])) } ws.send(JSON.stringify(['OK', a.id, ok, ''])) }
    if (t === 'REQ') { ws.subs.set(a, f); for (const e of db.values()) if (matchFilters(f, e)) ws.send(JSON.stringify(['EVENT', a, e])); ws.send(JSON.stringify(['EOSE', a])) }
    if (t === 'CLOSE') ws.subs.delete(a) }) })
  return { db, close: () => { for (const c of wss.clients) c.terminate(); wss.close() } }
}
