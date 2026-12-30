import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Customer, type Doc, type DocStatus } from './db'
import { today, totals } from './format'

export function useCustomerMap() {
  const list = useLiveQuery(() => db.customers.toArray(), []) ?? []
  return Object.fromEntries(list.map((c) => [c.id, c])) as Record<string, Customer>
}

export function effectiveStatus(d: Doc): DocStatus | undefined {
  if (d.kind === 'rechnung' && d.status === 'versendet' && d.dueDate && d.dueDate < today()) return 'ueberfaellig'
  return d.status
}

export const docGross = (d: Doc) => totals(d.items).gross

const netzWechsel = (f: () => void) => {
  window.addEventListener('online', f)
  window.addEventListener('offline', f)
  return () => {
    window.removeEventListener('online', f)
    window.removeEventListener('offline', f)
  }
}
export const useOnline = () => useSyncExternalStore(netzWechsel, () => navigator.onLine)
