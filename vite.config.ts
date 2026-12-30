import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

/** Legt sw.js an: Auftragsbuch samt kleinen Fotos bleibt auf dem Gerät und startet ohne Netz (angemeldet wird es in CrmApp) */
const ohneNetz = (): Plugin => ({
  name: 'ohne-netz',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const fest = readdirSync('public', { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^public\//, ''))
        .filter((f) => !f.startsWith('img/') || f.endsWith('-sm.webp'))
        .filter((f) => f !== 'robots.txt')
      const dateien = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...fest]
      const html = bundle['index.html']
      const summe = createHash('sha256').update(dateien.join()).update(html?.type === 'asset' ? html.source : '').update(swQuelle('', []))
      for (const f of fest) summe.update(readFileSync(`public/${f}`))
      const stand = summe.digest('hex').slice(0, 10)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swQuelle(stand, dateien) })
    },
  },
})

const swQuelle = (stand: string, dateien: string[]) => `// erzeugt in vite.config.ts
// v1 und v2 liegen auf derselben Adresse und teilen sich den Speicher: Name mit Pfad, nur eigene alte Stände löschen
const EIGEN = 'zaidel ' + self.registration.scope + ' '
const STAND = EIGEN + '${stand}'
const DATEIEN = ${JSON.stringify(dateien)}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STAND).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'no-cache' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((n) => Promise.all(n.filter((k) => k.startsWith(EIGEN) && k !== STAND).map((k) => caches.delete(k)))))
})

const seite = async (req) => {
  const da = await (await caches.open(STAND)).match('./')
  const netz = fetch(req)
  if (!da) return netz
  // schlechter Empfang: nach 3 Sekunden den gespeicherten Stand zeigen
  return Promise.race([netz.catch(() => da), new Promise((r) => setTimeout(r, 3000, da))])
}
const datei = async (req) => {
  const c = await caches.open(STAND)
  const da = await c.match(req)
  if (da) return da
  try {
    return await fetch(req)
  } catch (err) {
    const klein = await c.match(req.url.replace(/\\.webp$/, '-sm.webp'))
    if (klein) return klein
    throw err
  }
}
self.addEventListener('fetch', (e) => {
  const { request: r } = e
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return
  const pfad = r.url.slice(self.registration.scope.length).split(/[?#]/)[0]
  e.respondWith(r.mode === 'navigate' && (pfad === '' || pfad === 'index.html') ? seite(r) : datei(r))
})
`

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), ohneNetz()],
})
