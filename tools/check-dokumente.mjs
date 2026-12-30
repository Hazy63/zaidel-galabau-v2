// Angebot und Rechnung im echten Browser: Eingabe, Summen, Speichern, Abschlag, Nummern, Ausdruck.
// Aufruf (vorher `npx vite preview`): node tools/check-dokumente.mjs [baseUrl] [Abschnitte, z. B. 1,2], ohne Abschnitte alles
import puppeteer from 'puppeteer-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:4173/'
mkdirSync('shots', { recursive: true })
const teile = process.argv[3]?.split(',')
const dran = (n) => !teile || teile.includes(String(n))
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--lang=de-DE'] })
const errs = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}

/** Eigener Browser-Speicher je Block, auf Wunsch an einem anderen Tag */
async function start({ tag, user = 'u-buero' } = {}) {
  const ctx = await b.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport({ width: 1280, height: 900 })
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('dialog', (d) => d.accept())
  const am = (iso) => p.evaluateOnNewDocument((t) => {
    const D = Date
    const diff = t - D.now()
    window.Date = class extends D {
      constructor(...a) { a.length ? super(...a) : super(D.now() + diff) }
      static now() { return D.now() + diff }
    }
  }, Date.parse(iso))
  if (tag) await am(tag)
  await p.goto(base + '#/app', { waitUntil: 'networkidle0' })
  await p.evaluate((u) => localStorage.setItem('zaidel-session', u), user)
  await p.reload({ waitUntil: 'networkidle0' })
  const tabelle = (name) => p.evaluate((name) => new Promise((res) => {
    const o = indexedDB.open('zaidel-auftragsbuch')
    o.onsuccess = () => {
      const r = o.result.transaction(name).objectStore(name).getAll()
      r.onsuccess = () => (o.result.close(), res(r.result))
    }
  }), name)
  const ablegen = (doc) => p.evaluate((doc) => new Promise((res) => {
    const o = indexedDB.open('zaidel-auftragsbuch')
    o.onsuccess = () => {
      const t = o.result.transaction('docs', 'readwrite')
      t.objectStore('docs').put(doc)
      t.oncomplete = () => (o.result.close(), res())
    }
  }), doc)
  const go = async (hash) => {
    await p.goto(base + hash, { waitUntil: 'networkidle0' })
    await p.reload({ waitUntil: 'networkidle0' })
    await wait(300)
  }
  const knopf = async (text) => {
    const h = (await p.evaluateHandle((t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim().includes(t)), text)).asElement()
    if (!h) throw new Error(`Knopf nicht gefunden: ${text}`)
    return h
  }
  const text = () => p.evaluate(() => document.body.innerText.replace(/\u00a0/g, ' '))
  const summen = () => p.evaluate(() => [...document.querySelectorAll('dd')].slice(-3).map((d) => d.textContent.replace(/\s/g, ' ')))
  /** Feld leeren und wie am PC tippen; feld 0 = Menge, 1 = Einzelpreis der ersten Position */
  const tippe = async (feld, eingabe) => {
    const el = typeof feld === 'number' ? (await p.$$('input[inputmode=decimal]'))[feld] : feld
    await el.click({ count: 3 })
    await p.keyboard.press('Backspace')
    await p.keyboard.type(eingabe)
  }
  return { ctx, p, am, tabelle, ablegen, go, knopf, text, summen, tippe }
}
const cent = (t) => Number(t.replace(/[^\d-]/g, ''))
const netto = (d) => d.items.reduce((s, i) => s + Math.round(i.qty * i.price * 100), 0)

// 1) Zahlen tippen wie im Büro
if (dran(1)) {
  const { ctx, p, go, tabelle, tippe, summen, knopf } = await start()
  await go('#/app/auftraege/j6/dokument/d6')
  const pos = async () => (await wait(600), (await tabelle('docs')).find((d) => d.id === 'd6').items[0])
  await tippe(0, '0,5')
  await tippe(1, '1.234,50')
  let i = await pos()
  ok(i.qty === 0.5 && i.price === 1234.5, `Menge 0,5 und Preis 1.234,50 (gespeichert ${i.qty} × ${i.price})`)
  await tippe(0, '0.5')
  await tippe(1, '-50')
  i = await pos()
  ok(i.qty === 0.5, `Menge 0.5 mit Punkt vom Ziffernblock (gespeichert ${i.qty})`)
  ok(i.price === -50, `Nachlass -50 bleibt ein Abzug (gespeichert ${i.price})`)
  await tippe(0, '3')
  await tippe(1, '7,5')
  await p.click('h3')
  ok((await p.$$eval('input[inputmode=decimal]', (e) => e.slice(0, 2).map((x) => x.value))).join(' ') === '3 7,50', `Nach dem Tippen steht der Preis als 7,50 da (${await p.$$eval('input[inputmode=decimal]', (e) => e.slice(0, 2).map((x) => x.value).join(' '))})`)
  ok(cent((await summen())[0]) === 2250 + 24 * 2600 + 98000 + 13 * 3800, `Summe im Bearbeiten-Fenster stimmt (${(await summen())[0]})`)

  await go('#/app/auftraege/j5')
  await (await knopf('Bearbeiten')).click()
  await wait(300)
  const wert = (await p.evaluateHandle(() => [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Wert netto')).querySelector('input'))).asElement()
  await tippe(wert, '18.640')
  await (await knopf('Speichern')).click()
  await wait(400)
  const est = (await tabelle('jobs')).find((j) => j.id === 'j5').estimate
  ok(est === 18640, `Auftragswert 18.640 (gespeichert ${est})`)
  await ctx.close()
}

// 2) Summen auf dem Blatt
if (dran(2)) {
  const { ctx, p, go, tabelle, ablegen, summen } = await start()
  const d6 = (await tabelle('docs')).find((d) => d.id === 'd6')
  await ablegen({ ...d6, id: 'x1', number: 'AN-TEST-1', status: 'versendet', items: [{ id: 'a', title: 'A', qty: 2.5, unit: 'm²', price: 13.97 }, { id: 'b', title: 'B', qty: 2.5, unit: 'm²', price: 13.97 }, { id: 'c', title: 'C', qty: 2.5, unit: 'm²', price: 13.97 }, { id: 'd', title: 'D', qty: 1.125, unit: 'm³', price: 420 }] })
  await go('#/app/auftraege/j6/dokument/x1')
  const zeilen = await p.$$eval('.print-sheet table:last-of-type tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)))
  const pos = zeilen.filter((z) => z.length === 6)
  const [n, m, g] = (await summen()).map(cent)
  ok(pos.reduce((s, z) => s + cent(z[5]), 0) === n, `Zeilen ergeben die Nettosumme (${pos.map((z) => z[5]).join(' + ')} = ${n / 100})`)
  ok(n + m === g, `netto + MwSt. = Gesamtbetrag (${n / 100} + ${m / 100} = ${g / 100})`)
  ok(pos[3][2] === '1,125', `Menge 1,125 m³ steht voll auf dem Blatt (${pos[3][2]})`)
  await ctx.close()
}

// 3) Nichts geht verloren, nichts entsteht doppelt
if (dran(3)) {
  const { ctx, p, go, tabelle, tippe, knopf } = await start()
  await go('#/app/auftraege/j6/dokument/d6')
  await tippe(1, '199')
  await p.click('a[aria-label="Zurück"]')
  await wait(900)
  const preis = (await tabelle('docs')).find((d) => d.id === 'd6').items[0].price
  ok(preis === 199, `Preis tippen und sofort zurück: gespeichert (${preis})`)

  await go('#/app/auftraege/j6/dokument/d6')
  await tippe(1, '201')
  await (await knopf('')).evaluate(() => [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === 'Löschen').click())
  await wait(900)
  ok(!(await tabelle('docs')).some((d) => d.id === 'd6'), 'Gelöschtes Angebot bleibt gelöscht')

  await go('#/app/auftraege/j3/dokument/d3')
  await (await knopf('In Rechnung umwandeln')).evaluate((e) => (e.click(), e.click()))
  await wait(900)
  const re = (await tabelle('docs')).filter((d) => d.jobId === 'j3' && d.kind === 'rechnung')
  ok(re.length === 1, `Zweimal auf „In Rechnung umwandeln“ getippt: eine Rechnung (${re.map((d) => d.number).join(', ')})`)
  await ctx.close()
}

// 4) Abschlag und Schlussrechnung
if (dran(4)) {
  const { ctx, go, tabelle, knopf, summen, text } = await start()
  const docs = await tabelle('docs')
  const an = docs.find((d) => d.id === 'd1')
  const ab = docs.find((d) => d.id === 'd1r')
  ok(netto(ab) === Math.round(netto(an) * 0.4), `Abschlag 40 % von ${netto(an) / 100} € = ${Math.round(netto(an) * 0.4) / 100} € (Rechnung sagt ${netto(ab) / 100} €)`)
  await go('#/app/auftraege/j1?tab=dokumente')
  await (await knopf('Rechnung aus Angebot')).click()
  await wait(900)
  const [n] = (await summen()).map(cent)
  ok(n === netto(an) - netto(ab), `Schlussrechnung zieht den Abschlag ab (netto ${n / 100} €, Angebot ${netto(an) / 100} € minus ${netto(ab) / 100} €)`)
  await (await knopf('Vorschau')).click()
  await wait(300)
  ok((await text()).split('Bauvorhaben')[1]?.includes(ab.number), `Schlussrechnung nennt die Abschlagsrechnung ${ab.number}`)
  await ctx.close()
}

// 5) Beschriftung und Nummern, auch nach dem Jahreswechsel
if (dran(5)) {
  const { ctx, p, go, text } = await start()
  await go('#/app/auftraege/j1/dokument/d1r')
  const blatt = await p.$eval('.print-sheet', (e) => e.innerText)
  ok(blatt.includes('Rechnungs-Nr.'), `Beschriftung „Rechnungs-Nr.“ (${blatt.match(/\S*-Nr\./)?.[0]})`)
  ok(blatt.includes('Abschlagsrechnung 1 (40 %)'), 'Der Betreff steht auf dem Blatt')
  ok((await p.title()).includes('RE-') && (await p.title()).includes('Becker'), `PDF heißt nach Nummer und Kunde (${await p.title()})`)
  await go('#/app')
  ok(!(await p.title()).includes('RE-'), `Danach wieder der normale Titel (${await p.title()})`)
  await ctx.close()

  const jan = await start({ tag: '2027-01-14T10:00:00' })
  const docs = (await jan.tabelle('docs')).filter((d) => d.number)
  const falsch = docs.filter((d) => d.number.split('-')[1] !== d.date.slice(0, 4))
  ok(!falsch.length, `Vorführung am 14.01.2027: Jahr in der Nummer passt zum Datum (${falsch.map((d) => `${d.number} vom ${d.date}`).join(', ') || 'alle'})`)
  const verweis = docs.find((d) => d.id === 'd1r').items[0].title
  ok(verweis.includes(docs.find((d) => d.id === 'd1').number), `Abschlag nennt die Nummer des Angebots („${verweis}“)`)
  await jan.go('#/app/auftraege/j3/dokument/d3')
  await (await jan.knopf('In Rechnung umwandeln')).click()
  await wait(900)
  const alle = (await jan.tabelle('docs')).filter((d) => d.kind === 'rechnung').map((d) => d.number)
  ok(new Set(alle).size === alle.length && alle.sort().at(-1) === 'RE-2027-053', `Nächste Rechnung läuft weiter (${alle.join(', ')})`)
  await jan.ctx.close()
}

// 6) Ausdruck: nichts zerrissen, Rand auf jeder Seite
if (dran(6)) {
  const { ctx, p, go, tabelle, ablegen } = await start()
  const d6 = (await tabelle('docs')).find((d) => d.id === 'd6')
  const blatt = async (n) => {
    if (n) await ablegen({ ...d6, id: 'l' + n, number: 'AN-TEST-' + n, status: 'versendet', items: Array.from({ length: n }, (_, i) => ({ id: 'i' + i, title: `Betonsteinpflaster liefern und verlegen, Abschnitt ${i + 1}`, detail: i % 3 ? undefined : 'Farbe grau-anthrazit, Läuferverband', qty: 10 + i, unit: 'm²', price: 64 })) })
    await go(n ? `#/app/auftraege/j6/dokument/l${n}` : '#/app/auftraege/j1/dokument/d1')
    const pdf = Buffer.from(await p.pdf({ preferCSSPageSize: true, printBackground: true }))
    writeFileSync(`shots/druck-${n || 'd1'}.pdf`, pdf)
    return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
  }
  const seiten = [await blatt(0), await blatt(14), await blatt(40)]
  ok(seiten.join() === '1,2,3', `Seiten bei 8, 14 und 40 Positionen (${seiten.join(', ')})`)
  await p.emulateMediaType('print')
  const css = await p.evaluate(() => {
    const rand = [...document.styleSheets].flatMap((s) => [...s.cssRules]).flatMap((r) => (r instanceof CSSMediaRule ? [...r.cssRules] : [r])).find((r) => r instanceof CSSPageRule)?.style
    const zusammen = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.children.length > 2).every((e) => { for (let x = e; x && !x.matches('.print-sheet'); x = x.parentElement) if (getComputedStyle(x).breakInside.startsWith('avoid')) return true })
    return { oben: rand?.marginTop, unten: rand?.marginBottom, summe: zusammen('.print-sheet dl'), zeilen: zusammen('.print-sheet tbody tr') }
  })
  ok(parseFloat(css.oben) >= 10 && parseFloat(css.unten) >= 10, `Jede Seite hat oben und unten Rand (${css.oben} / ${css.unten})`)
  ok(css.summe && css.zeilen, `Summenblock und Zeilen werden nicht zerrissen (Summe ${css.summe}, Zeilen ${css.zeilen})`)
  await ctx.close()
}

// 7) Zahlungserinnerung zur überfälligen Rechnung, auch für Kunden ohne E-Mail
if (dran(7)) {
  const { ctx, p, go, tabelle, ablegen, knopf, summen } = await start()
  const d12r = (await tabelle('docs')).find((d) => d.id === 'd12r')
  await go('#/app/auftraege/j12/dokument/d12r')
  const gesamt = (await summen())[2]
  await p.evaluate(() => { window.print = () => {} })
  await (await knopf('Zahlungserinnerung')).click()
  await wait(200)
  const brief = (await p.$eval('.print-sheet', (e) => e.innerText)).replace(/\u00a0/g, ' ')
  const de = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) }
  ok([d12r.number, gesamt, `war am ${de(-19)} fällig`, `bis zum ${de(7)}`, 'Ingrid Roth'].every((x) => brief.includes(x)), `Erinnerung nennt Nummer, Betrag ${gesamt}, Fälligkeit und neue Frist`)
  ok((await p.title()).startsWith('Zahlungserinnerung RE-'), `PDF heißt ${await p.title()}`)
  await (await knopf('PDF / Drucken')).click()
  await wait(400)
  ok((await tabelle('activities')).filter((a) => a.text === `Zahlungserinnerung zu ${d12r.number} erstellt`).length === 1, 'Erinnerung steht einmal im Verlauf')
  await ablegen({ ...d12r, id: 'm1', jobId: 'j1' })
  await go('#/app/auftraege/j1/dokument/m1')
  const mail = () => p.$eval('a[href^="mailto:"]', (a) => decodeURIComponent(a.href))
  ok((await mail()).includes('unsere Rechnung RE-'), 'Mail zur Rechnung: „unsere Rechnung“')
  await (await knopf('Zahlungserinnerung')).click()
  await wait(200)
  ok((await mail()).includes('Zahlungserinnerung zur Rechnung RE-') && (await mail()).includes('Bitte überweisen Sie'), 'Mail enthält die Erinnerung')
  await go('#/app/auftraege/j1/dokument/d1r')
  ok(!(await p.$$eval('button', (e) => e.some((x) => x.textContent.includes('Zahlungserinnerung')))), 'Nicht fällige Rechnung: kein Knopf')
  await ctx.close()
}

await b.close()
ok(errs.length === 0, `keine JS-Fehler ${errs.join(' | ')}`)
