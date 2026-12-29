// ---------- Tela: tudo vira texto, nunca HTML, porque os perfis vêm de estranhos ----------
export const h = (tag, props, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e && k !== 'list' && k !== 'role') e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false && x !== ''))
  return e
}
export const $ = document.getElementById('app')
export const paint = (...k) => { document.querySelector('.toast:not(.novo)')?.remove(); $.replaceChildren(...k.flat(9).filter(Boolean)); scrollTo(0, 0) }
export const toast = t => { document.querySelector('.toast')?.remove(); const e = h('div', { className: 'toast novo', role: 'status' }, t); document.body.append(e); if (e.showPopover) { e.popover = 'manual'; e.showPopover() } setTimeout(() => e.classList.remove('novo'), 1200); setTimeout(() => e.remove(), 4500) }
export const sheet = (...kids) => {
  const d = h('dialog', { onclose: () => d.remove(), onclick: e => e.target === d && d.close() }, h('div', { className: 'sheet' }, kids))
  document.body.append(d); d.showModal(); return d
}
export const btn = (t, onclick, cls = '') => h('button', { type: 'button', className: 'btn ' + cls, onclick }, t)
