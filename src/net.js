// Rede: a mesma interface para os mensageiros reais e para a rede de faz de conta.
//   publish(ev) -> Promise   query(filter) -> Promise<ev[]>   subscribe(filter, cb) -> fecha()
import { SimplePool } from 'nostr-tools/pool'
import { matchFilter } from 'nostr-tools/filter'

// Conferidos em 28/12/2026: aceitam as buscas do app. relay.damus.io e relay.nostr.band não responderam.
export const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.nostr.net', 'wss://offchain.pub', 'wss://nostr.oxtr.dev']

export function relayNet(relays) {
  const pool = new SimplePool()
  return {
    // Basta um mensageiro aceitar; os outros são redundância.
    publish: ev => Promise.any(pool.publish(relays, ev).map(p => Promise.race([p,
      new Promise((_, no) => setTimeout(no, 9000, new Error('tempo')))]).then(r => {
        if (typeof r === 'string' && /^connection (failure|skipped)/.test(r)) throw new Error(r)
        return r
      }))),
    query: f => pool.querySync(relays, f, { maxWait: 6000 }),
    subscribe: (f, cb) => { const s = pool.subscribeMany(relays, f, { onevent: cb }); return () => s.close() },
    close: () => pool.close(relays),
  }
}

export function memoryNet() {
  const store = new Map(), subs = new Set()
  const addr = e => e.kind + e.pubkey + (e.tags.find(t => t[0] === 'd')?.[1] ?? '')
  return {
    async publish(ev) { store.set(addr(ev), ev); for (const s of [...subs]) if (matchFilter(s.f, ev)) s.cb(ev) },
    async query(f) { return [...store.values()].filter(e => matchFilter(f, e)) },
    subscribe(f, cb) {
      const s = { f, cb }; subs.add(s)
      for (const e of [...store.values()]) if (matchFilter(f, e)) queueMicrotask(() => subs.has(s) && cb(e))
      return () => subs.delete(s)
    },
    close() { subs.clear() },
  }
}
