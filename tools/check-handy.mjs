// Handy 390x844: kann jemand ohne PC-Übung alles lesen und finden? Aufruf: node tools/check-handy.mjs [baseUrl]
import puppeteer from 'puppeteer-core'

const base = process.argv[2] ?? 'http://localhost:4173/'
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--lang=de-DE'] })
const p = await b.newPage()
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}
const go = async (hash) => {
  await p.goto(base + hash, { waitUntil: 'networkidle0' })
  await p.reload({ waitUntil: 'networkidle0' })
  await wait(500)
}
const klick = (t) => p.evaluate((t) => [...document.querySelectorAll('button')].find((e) => e.textContent.includes(t)).click(), t).then(() => wait(800))
const text = () => p.evaluate(() => document.body.innerText)

await go('#/app')
await p.evaluate(() => localStorage.setItem('zaidel-session', 'u-dz'))

await go('#/app/auftraege/j1')
ok(await p.evaluate(() => [...document.querySelectorAll('button')].filter((e) => /^(Übersicht|Fotos|Dokumente|Notizen|Verlauf)/.test(e.textContent)).every((e) => e.getBoundingClientRect().right <= innerWidth)), 'Auftrag: alle fünf Reiter ohne Wischen sichtbar')

await go('#/app/auftraege/j1?tab=dokumente')
ok(await p.evaluate(() => [...document.querySelectorAll('a[href*="/dokument/"]')].every((a) => a.innerText.includes('€'))), 'Dokumentliste: Betrag steht auch am Handy da')

await klick('Angebot erstellen')
const t = await text()
ok(['Menge', 'Einheit', 'Preis je Einheit'].every((w) => t.includes(w)), 'Angebot: Zahlenfelder sind beschriftet')
ok(await p.evaluate(() => [...document.querySelectorAll('textarea')].every((e) => e.scrollHeight <= e.clientHeight + 2)), 'Angebot: Einleitung und Schlusstext ganz lesbar')

await go('#/app')
await klick('Neuer Auftrag')
ok((await text()).includes('Es fehlt noch: was gemacht werden soll, Name, Ort'), 'Neuer Auftrag: sagt, was fehlt')

// Tablet quer: „Heute im Einsatz“ war rechts abgeschnitten
await p.setViewport({ width: 1024, height: 768 })
await go('#/app')
ok(await p.evaluate(() => { const k = [...document.querySelectorAll('main .shadow-card')]; return k.length > 0 && k.every((e) => e.scrollWidth - e.clientWidth <= 2) }), 'Übersicht bei 1024 px: keine Karte schneidet etwas ab')

await b.close()
