// Rechenwege von Angebot und Rechnung gegen eine exakte Ganzzahl-Rechnung. Aufruf: node tools/test-rechnen.mjs
import * as f from '../src/crm/format.ts'

const ok = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}
const cent = (text) => Number(text.replace(/[^\d-]/g, '')) // "1.234,50 €" -> 123450
const rund = (a, b) => (a < 0n ? -1n : 1n) * (((a < 0n ? -a : a) * 2n + b) / (2n * b)) // kaufmännisch a/b

// 5000 zufällige Belege: Menge bis 3, Preis bis 2 Nachkommastellen, dazu Nachlässe
let seed = 7
const zufall = (n) => (seed = (seed * 48271) % 2147483647) % n
let fehler = 0
let beispiel = ''
for (let i = 0; i < 5000; i++) {
  const pos = Array.from({ length: 1 + zufall(12) }, () => ({ q: 1 + zufall(60000), p: (zufall(9) ? 1 : -1) * (1 + zufall(50000)) }))
  const netto = pos.reduce((s, x) => s + rund(BigInt(x.q * x.p), 1000n), 0n)
  const mwst = rund(netto * 19n, 100n)
  const t = f.totals(pos.map((x) => ({ qty: x.q / 1000, price: x.p / 100 })))
  const soll = [netto, mwst, netto + mwst].map(Number)
  const ist = [t.net, t.vat, t.gross].map((n) => cent(f.money(n)))
  if (soll.some((s, k) => s !== ist[k])) {
    fehler++
    beispiel ||= `z. B. ${pos.map((x) => `${x.q / 1000} × ${x.p / 100}`).join(' + ')}: soll ${soll}, ist ${ist} (Cent)`
  }
}
ok(!fehler, `5000 Belege: Summe der Zeilen = netto, netto + MwSt. = Gesamtbetrag (${fehler} falsch) ${beispiel}`)

ok(f.money(f.totals([{ qty: 1, price: 97.5 }]).vat) === f.money(18.53), `19 % auf 97,50 € = 18,53 € (ist ${f.money(f.totals([{ qty: 1, price: 97.5 }]).vat)}, exakt 18,525)`)
ok(f.num(1.125) === '1,125', `Aufmaß mit drei Nachkommastellen bleibt lesbar (ist ${f.num(1.125)})`)

for (const [text, soll] of [['1.234,50', 1234.5], ['1.234', 1234], ['12.345.678,9', 12345678.9], ['0,5', 0.5], ['0.5', 0.5], ['0.125', 0.125], ['12.50', 12.5], ['-50', -50], ['−12,5', -12.5], ['1 200 €', 1200], ['', undefined], ['-', NaN], ['zwölf', NaN]])
  ok(Object.is(f.parseNum?.(text), soll), `Eingabe "${text}" = ${soll} (ist ${f.parseNum?.(text)})`)
