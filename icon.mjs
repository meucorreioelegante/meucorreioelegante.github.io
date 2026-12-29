import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROME }), p = await b.newPage()
for (const s of [192, 512]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<style>*{margin:0}</style><svg width="${s}" height="${s}" viewBox="0 0 100 100" style="display:block"><rect width="100" height="100" fill="#2850c8"/><path d="M30 20h40v60L50 64 30 80z" fill="#fff"/><path d="M50 53c-9-6-12-10-12-14a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 4-3 8-12 14z" fill="#d92c6e"/></svg>`); await p.screenshot({ path: `icone-${s}.png` }) }
await b.close()
