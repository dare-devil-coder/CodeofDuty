// Remember capabilities on this device only. No project content is cached here.
import type { Created, Operation, Snapshot } from './contracts'

export class LinkClosed extends Error {}
export async function call<T = Snapshot>(data: Operation): Promise<T> {
  const res = await fetch('/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(40000),
  })
  const result = (await res.json()) as T & { error?: string }
  if (res.status === 410 || res.status === 404)
    throw new LinkClosed(result.error || 'This link is closed.')
  if (!res.ok) throw new Error(result.error || 'Unable to open this project.')
  return result as T
}
export function note(e: unknown) {
  return e instanceof Error && (e.name === 'Error' || e instanceof LinkClosed)
    ? e.message
    : 'Connection interrupted. Check your connection and refresh.'
}
export function link(role: 'f' | 'c', key: string) {
  return window.location.origin + '/' + role + '/' + key
}
function store(
  mode: IDBTransactionMode,
  apply: (s: IDBObjectStore) => IDBRequest,
) {
  return new Promise<Created[]>((resolve, reject) => {
    const db = indexedDB.open('briefready-links', 1)
    db.onupgradeneeded = () =>
      db.result.createObjectStore('links', { keyPath: 'freelancer' })
    db.onerror = () => reject(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('links', mode)
      const req = apply(tx.objectStore('links'))
      tx.oncomplete = () => {
        db.result.close()
        resolve(Array.isArray(req.result) ? req.result : [])
      }
      tx.onabort = () => {
        db.result.close()
        reject(tx.error)
      }
    }
  })
}
export const remember = (keys: Created) =>
  store('readwrite', (s) => s.put(keys))
export const forget = (key: string) => store('readwrite', (s) => s.delete(key))
export const savedLinks = () =>
  store('readonly', (s) => s.getAll()).then((items) =>
    items.filter((i) => i.expires > Date.now()).reverse(),
  )

// The unsent reply is keyed by a one-way digest, never by the link.
export async function draftName(key: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(key),
  )
  return 'client-draft:' + Array.from(new Uint8Array(digest)).join('.')
}
