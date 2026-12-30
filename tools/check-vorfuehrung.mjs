// Die Vorführung aus der Projektnotiz, samt falscher Bedienung, Funkloch und Wochenende.
// Aufruf (vorher `npx vite preview`): node tools/check-vorfuehrung.mjs [baseUrl] [Abschnitte, z. B. 1,2], ohne Abschnitte alles
import http from 'node:http'
import { Readable } from 'node:stream'
import puppeteer from 'puppeteer-core'

const base = process.argv[2] ?? 'http://localhost:4173/'
const teile = process.argv[3]?.split(',')
const dran = (n) => !teile || teile.includes(String(n))
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--lang=de-DE'] })
const errs = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}
const HANDY = { width: 390, height: 844, isMobile: true, hasTouch: true }
const PC = { width: 1440, height: 900 }

async function start(vp = HANDY, tag, ctx) {
  ctx ??= await b.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport(vp)
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('dialog', (d) => d.accept())
  if (tag)
    await p.evaluateOnNewDocument((t) => {
      const D = Date
      const diff = t - D.now()
      window.Date = class extends D {
        constructor(...a) { a.length ? super(...a) : super(D.now() + diff) }
        static now() { return D.now() + diff }
      }
    }, Date.parse(tag))
  const s = {
    p,
    ctx,
    text: () => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim()),
    klick: (sel, t) => p.evaluate((sel, t) => { const e = [...document.querySelectorAll(sel)].find((e) => (e.textContent.trim() || e.getAttribute('aria-label') || '').includes(t)); if (!e) throw new Error(`nicht gefunden: ${sel} „${t}“`); e.click() }, sel, t).then(() => wait(600)),
    go: (hash) => p.goto(base + hash, { waitUntil: 'networkidle0' }).then(() => p.reload({ waitUntil: 'networkidle0' })).then(() => wait(300)),
    als: async (user, hash = '#/app') => {
      await p.goto(base + '#/app', { waitUntil: 'networkidle0' })
      await p.evaluate((u) => localStorage.setItem('zaidel-session', u), user)
      await s.go(hash)
    },
    anfrage: async () => {
      await p.type('form input[placeholder^="Ihr Name"]', 'Max Test')
      await p.type('form input[placeholder="Telefon"]', '0171 1234567')
      await p.type('form textarea', 'Terrasse ca. 25 m²')
      await p.click('form input[type=checkbox]')
      await s.klick('form button', 'Anfrage senden')
      await p.waitForFunction(() => document.body.innerText.includes('Danke, Max'), { timeout: 10000 }).catch(() => {})
    },
    anmelden: async (name, pin) => {
      await s.klick('button', name)
      for (const k of pin) await p.keyboard.press(k)
      await wait(900)
    },
  }
  return s
}

// 1) Schritt 2 bis 5: Anfrage nur mit Pflichtfeldern, Angebot, abmelden, als Paul weiter
if (dran(1)) {
  const s = await start()
  await s.p.goto(base + '#/kontakt', { waitUntil: 'networkidle0' })
  const verdeckt = await s.p.evaluate(async () => {
    document.documentElement.style.scrollBehavior = 'auto'
    const namen = []
    for (const f of document.querySelectorAll('form :is(input:not([type=file]), textarea, button)')) {
      f.scrollIntoView({ block: 'end' })
      await new Promise((r) => setTimeout(r, 400))
      const r = f.getBoundingClientRect()
      const oben = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (oben !== f && !f.contains(oben)) namen.push(f.placeholder || f.textContent || f.type)
    }
    return namen
  })
  ok(!verdeckt.length, `Kein Formularfeld liegt unter „Jetzt anrufen“ (${verdeckt.join(', ') || 'keins'})`)
  await s.anfrage()
  await s.klick('a', 'Im Auftragsbuch ansehen')
  await s.anmelden('Büro Zaidel', '1234')
  const auftrag = await s.text()
  ok(auftrag.includes('Max Test') && !/· ,|, –|· –/.test(auftrag), `Auftrag ohne Adresse zeigt keine Lücken (${auftrag.match(/Max Test.{0,14}/)?.[0]})`)
  ok(!(await s.p.$('iframe')), 'Ohne Adresse keine Weltkarte')
  await s.klick('button', 'Dokumente')
  await s.klick('button', 'Angebot erstellen')
  await s.klick('button', 'Aus Leistungskatalog')
  await s.klick('[role=dialog] button', 'Natursteinpflaster Granit')
  const zeile = await s.p.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find((e) => e.textContent.includes('Natursteinpflaster Granit')).textContent)
  ok(zeile.includes('1×'), `Tipp im Leistungskatalog ist zu sehen („${zeile}“)`)
  await s.klick('[role=dialog] button', 'Schließen')
  await s.klick('button', 'Vorschau')
  const blatt = await s.p.$eval('.print-sheet', (e) => e.innerText)
  ok(!/· ,|, –|· –|\n–/.test(blatt), 'Angebot ohne Adresse zeigt keine Striche und Lücken')
  await (await s.p.$('select')).select('angenommen')
  await wait(500)
  await s.klick('a', 'Zurück')
  await s.klick('button', 'Verlauf')
  ok((await s.text()).includes('Anfrage → Beauftragt'), 'Verlauf nennt den echten vorherigen Status')
  await s.klick('header button', 'Büro')
  await s.anmelden('Paul M.', '2222')
  const paul = await s.text()
  ok(paul.includes('Deine Baustelle heute') || paul.includes('DEINE BAUSTELLE HEUTE'), `Nach dem Personenwechsel startet Paul bei „Heute“ (${s.p.url().split('#')[1]})`)
  await s.go('#/app')
  const feed = await s.p.evaluate(() => [...document.querySelectorAll('ol li')].map((e) => e.innerText.replace(/\s+/g, ' ')))
  ok(feed.length > 0 && feed.every((z) => /Hofeinfahrt|Grünpflege/.test(z)), `Paul sieht nur Neues von seinen Baustellen (${feed.find((z) => !/Hofeinfahrt|Grünpflege/.test(z)) ?? 'ja'})`)
  await s.ctx.close()
}

// 2) Zweimal tippen
if (dran(2)) {
  const s = await start()
  await s.als('u-paul', '#/app/auftraege/j1?tab=notizen')
  await s.p.type('textarea', 'Doppelt getippt')
  await s.p.evaluate(() => { const k = document.querySelector('button[aria-label=Senden]'); k.click(); setTimeout(() => k.click()) })
  await wait(700)
  const n = ((await s.text()).match(/Doppelt getippt/g) ?? []).length
  ok(n === 1, `Notiz zweimal getippt, einmal gespeichert (${n})`)
  await s.go('#/app/auftraege/j1')
  await s.p.type('input[placeholder="Neue Aufgabe …"]', 'Doppelte Aufgabe')
  await s.p.evaluate(() => { const k = document.querySelector('input[placeholder="Neue Aufgabe …"] + button'); k.click(); setTimeout(() => k.click()) })
  await wait(700)
  const a = ((await s.text()).match(/Doppelte Aufgabe/g) ?? []).length
  ok(a === 1, `Aufgabe zweimal getippt, einmal angelegt (${a})`)
  await s.ctx.close()
}

// 3) Funkloch, nachdem die Seite einmal offen war
if (dran(3)) {
  const s = await start()
  await s.p.goto(base, { waitUntil: 'networkidle0' })
  await s.p.setOfflineMode(true)
  await s.klick('a', 'Vor-Ort-Termin anfragen')
  await wait(700)
  await s.anfrage()
  ok((await s.text()).includes('Danke, Max'), 'Ohne Netz: Anfrage geht durch')
  await s.klick('a', 'Team-Login')
  const offen = (await s.text()).includes('Wer bist du?')
  ok(offen, 'Ohne Netz: Auftragsbuch geht auf')
  if (offen) {
    await s.anmelden('Paul M.', '2222')
    await s.klick('a', 'Hofeinfahrt')
    ok((await s.text()).includes('Mainstraße 14') && !(await s.p.$('iframe')), 'Ohne Netz: Auftrag offen, kein kaputtes Kartenfeld')
  }
  await s.ctx.close()
}

// 4) Jeder Tag taugt für die Vorführung, niemand steht auf zwei Baustellen
for (const tag of !dran(4) ? [] : ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-14']) {
  const s = await start(PC, `${tag}T10:00:00`)
  await s.als('u-paul')
  const heute = !(await s.text()).includes('Heute keine Einsätze')
  const plan = await s.p.evaluate((tag) => new Promise((res) => {
    const o = indexedDB.open('zaidel-auftragsbuch')
    o.onsuccess = () => {
      const r = o.result.transaction('visits').objectStore('visits').getAll()
      r.onsuccess = () => {
        o.result.close()
        const je = {}
        for (const v of r.result) if (!/\d+:\d\d/.test(v.note ?? '')) for (const u of v.userIds) (je[`${u} ${v.date}`] ??= new Set()).add(v.jobId)
        res({
          doppelt: Object.keys(je).filter((k) => je[k].size > 1),
          frei: [...new Set(r.result.map((v) => v.date))].filter((d) => d !== tag && ([0, 6].includes(new Date(d + 'T12:00').getDay()) || /-(01-0[16]|12-2[56])$/.test(d))),
        })
      }
    }
  }), tag)
  ok(heute && !plan.doppelt.length && !plan.frei.length, `${tag}: Paul hat heute eine Baustelle (${heute}), doppelt verplant: ${plan.doppelt.length}, an freien Tagen: ${plan.frei.join(', ') || 'nichts'}`)
  await s.ctx.close()
}

// 5) Beispiele vom 5.1., Vorführung am 14.1. auf demselben Gerät
if (dran(5)) {
  let s = await start(HANDY, '2027-01-05T10:00:00')
  await s.p.goto(base + '#/app', { waitUntil: 'networkidle0' })
  ok(!(await s.text()).includes('auf heute setzen'), 'Frische Beispiele: kein Hinweis')
  await s.p.close()
  s = await start(HANDY, '2027-01-14T10:00:00', s.ctx)
  await s.p.goto(base + '#/app', { waitUntil: 'networkidle0' })
  await wait(300)
  const da = (await s.text()).includes('05.01.2027')
  if (da) await s.klick('button', 'auf heute setzen')
  await s.p.waitForFunction(() => document.body.innerText.includes('Wer bist du?') && !document.body.innerText.includes('auf heute setzen'), { timeout: 10000 }).catch(() => {})
  await wait(300)
  await s.p.evaluate(() => localStorage.setItem('zaidel-session', 'u-paul'))
  await s.go('#/app')
  ok(da && !(await s.text()).includes('Heute keine Einsätze'), 'Alte Beispiele: Anmeldung weist darauf hin, ein Tipp setzt sie auf heute')
  await s.ctx.close()
}

// 6) Laptop: Reiter und Einsatzplan, Wortlaut
if (dran(6)) {
  const s = await start(PC)
  await s.als('u-buero', '#/app/auftraege/j1')
  const reiter = await s.p.evaluate(async () => {
    scrollTo(0, 400)
    await new Promise((r) => setTimeout(r, 300))
    const e = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Verlauf').closest('.sticky, .lg\\:static')
    return { oben: Math.round(e.getBoundingClientRect().bottom), farbe: getComputedStyle(e).backgroundColor }
  })
  ok(reiter.oben <= 0 || !/, 0\)$/.test(reiter.farbe), `Reiter liegen beim Scrollen nicht durchsichtig über dem Text (${JSON.stringify(reiter)})`)
  await s.go('#/app/plan')
  const spalten = await s.p.evaluate(() => [...document.querySelectorAll('.grid')].filter((g) => g.children.length === 7 && g.offsetParent).map((g) => [...g.children].map((c) => Math.round(c.getBoundingClientRect().left)).join()))
  ok(spalten.length > 3 && new Set(spalten).size === 1, `Einsatzplan: alle Zeilen stehen unter ihrem Tag (${new Set(spalten).size} verschiedene Raster)`)
  await s.go('#/app/kunden/c7')
  ok(!(await s.text()).includes('seit vor'), 'Kunde: kein „Kunde seit vor 4 Tagen“')
  await s.ctx.close()
}

// 7) Baustellenfoto auf die Website und wieder herunter
if (dran(7)) {
  const s = await start()
  const bilder = async () => {
    await s.go('#/arbeiten')
    await s.p.waitForSelector('ul li img')
    await wait(500)
    return s.p.$$eval('ul li button.frame img', (e) => e.map((i) => ({ titel: i.alt, da: i.complete && i.naturalWidth > 0, blob: i.src.startsWith('blob:') })))
  }
  const oeffnen = async () => {
    await s.go('#/app/auftraege/j1?tab=fotos')
    await s.p.evaluate(() => [...document.querySelectorAll('.grid > button')].at(-1).click())
    await wait(300)
  }
  const vorher = await bilder()
  await s.als('u-buero', '#/app/auftraege/j1?tab=fotos')
  const fotos = await s.p.$$eval('.grid > button', (e) => e.length)
  await (await s.p.$('input[type=file][multiple]')).uploadFile('public/img/pflasterweg-geschwungen.webp')
  await s.p.waitForFunction((n) => document.querySelectorAll('.grid > button').length > n, { timeout: 10000 }, fotos).catch(() => {})
  await oeffnen()
  await s.p.type('input[placeholder^="Beschreibung"]', 'Bei Familie Müller, Rinne fehlt noch')
  await s.klick('button[aria-pressed]', 'Auf die Website')
  const zu = () => s.p.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].at(-1).disabled)
  ok(await zu(), 'Foto geht ohne Einverständnis des Kunden nicht auf die Website')
  await s.p.type('[role=dialog] input[maxlength]', 'Einfahrt mit neuer Rinne')
  await s.p.click('[role=dialog] input[type=checkbox]')
  if (process.env.BILD) await s.p.screenshot({ path: `${process.env.BILD}-freigeben.png` })
  await s.klick('[role=dialog] button', 'Auf die Website')
  const mit = await bilder()
  if (process.env.BILD) await s.p.screenshot({ path: `${process.env.BILD}-website.png` })
  ok(mit.length === vorher.length + 1 && mit[0].titel === 'Einfahrt mit neuer Rinne' && mit[0].da && mit[0].blob, `Freigegebenes Foto steht vorne auf der Website (${vorher.length} → ${mit.length}, „${mit[0].titel}“)`)
  ok(!(await s.p.content()).includes('Müller'), 'Die interne Beschreibung steht nicht auf der Website')
  await s.klick('[role=tab]', 'Pflaster')
  await s.klick('button.frame', '')
  ok(await s.p.$eval('.lb-img', (i) => i.decode().then(() => i.src.startsWith('blob:') && i.naturalWidth > 0)), 'Groß ansehen klappt, Bereich stimmt')
  await oeffnen()
  await s.klick('button[aria-pressed=true]', 'Auf die Website')
  await s.klick('[role=dialog] button', 'Herunternehmen')
  ok((await bilder()).length === vorher.length, 'Heruntergenommenes Foto ist von der Website weg')
  await s.als('u-paul', '#/app/auftraege/j1?tab=fotos')
  await oeffnen()
  ok((await s.p.$('input[placeholder^="Beschreibung"]')) && !(await s.p.$('button[aria-pressed]')), 'Mitarbeiter können nichts auf die Website stellen')
  await s.ctx.close()
}

// 8) Baustelle ohne Empfang: Auftragsbuch frisch starten, arbeiten, wieder starten
if (dran(8)) {
  // eigener Zwischenserver, weil setOfflineMode den Service Worker nicht vom Netz trennt
  let netz = 'an'
  const z = http.createServer(async (q, r) => {
    if (netz === 'aus') return q.socket.destroy()
    if (netz === 'haengt') return
    const a = await fetch(new URL(q.url.slice(1), base))
    r.writeHead(a.status, { 'content-type': a.headers.get('content-type') ?? '' })
    Readable.fromWeb(a.body).pipe(r)
  })
  await new Promise((r) => z.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${z.address().port}/`
  const s = await start()
  const speicher = () => s.p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length + (await caches.keys()).length)
  await s.p.goto(url, { waitUntil: 'networkidle0' })
  ok((await speicher()) === 0, 'Besucher der Website: nichts wird auf dem Gerät abgelegt')
  await s.p.goto(url + '#/app', { waitUntil: 'networkidle0' })
  await s.p.evaluate(() => { localStorage.setItem('zaidel-session', 'u-paul'); return Promise.race([navigator.serviceWorker.ready.then(() => 0), new Promise((r) => setTimeout(r, 5000))]) })
  await s.p.goto('about:blank')
  netz = 'aus'
  await s.p.setOfflineMode(true)
  const auf = (hash) => s.p.goto('about:blank').then(() => s.p.goto(url + hash)).then(() => wait(1200)).catch((e) => console.log('   ' + e.message))
  await auf('#/app')
  ok((await s.text()).includes('Kein Netz. Du kannst normal weiterarbeiten'), 'Ohne Empfang frisch geöffnet: Auftragsbuch startet und sagt es')
  if (process.env.BILD) await s.p.screenshot({ path: `${process.env.BILD}-start.png` })
  await auf('#/app/auftraege/j1?tab=fotos')
  const heil = () => s.p.$$eval('.grid > button img', (e) => [e.length, e.filter((i) => i.complete && i.naturalWidth > 0).length])
  const [n, da] = await heil()
  ok(n > 0 && n === da, `Fotos des Auftrags sind da (${da} von ${n})`)
  const feld = await s.p.$('input[type=file][multiple]')
  await feld?.uploadFile('public/img/pflasterweg-geschwungen.webp')
  await s.p.waitForFunction((n) => document.querySelectorAll('.grid > button').length > n, { timeout: 10000 }, n).catch(() => {})
  await auf('#/app/auftraege/j1?tab=fotos')
  const nach = await heil()
  ok(nach[0] === n + 1 && nach[1] === n + 1, `Neues Foto ohne Empfang übersteht den Neustart (${nach})`)
  await s.p.evaluate(() => [...document.querySelectorAll('.grid > button')].at(0)?.click())
  await wait(800)
  ok(await s.p.$$eval('.fixed img[src$=".webp"]:not([src$="-sm.webp"])', (e) => e.length > 0 && e.every((i) => i.complete && i.naturalWidth > 0)), 'Foto lässt sich ohne Empfang groß ansehen')
  if (process.env.BILD) await s.p.screenshot({ path: `${process.env.BILD}-foto.png` })
  await s.p.setOfflineMode(false)
  netz = 'haengt'
  const t = Date.now()
  await auf('#/app')
  ok((await s.text()).includes('Paul') && Date.now() - t < 9000, `Empfang hängt: startet trotzdem (${Date.now() - t} ms)`)
  netz = 'an'
  await auf('#/app')
  ok(!(await s.text()).includes('Kein Netz'), 'Wieder Empfang: Hinweis ist weg')
  await s.ctx.close()
  z.closeAllConnections()
  z.close()
}

await b.close()
ok(errs.length === 0, `keine JS-Fehler ${errs.join(' | ')}`)
