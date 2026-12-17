// Receipt photos for demo mode. They are kept in IndexedDB, which holds files comfortably,
// unlike localStorage (a few MB of text at most).

const DB_NAME = 'accounts.demo.receipts'
const STORE = 'receipts'
const DB_VERSION = 1

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open receipt storage'))
    request.onblocked = () => reject(new Error('Receipt storage is busy in another tab'))
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Receipt storage failed'))
    })
  } finally {
    db.close()
  }
}

export function putReceipt(key: string, blob: Blob): Promise<IDBValidKey> {
  return run('readwrite', (store) => store.put(blob, key))
}

export function getReceipt(key: string): Promise<Blob | null> {
  return run<Blob | undefined>('readonly', (store) => store.get(key)).then((blob) => blob ?? null)
}

export function removeReceipt(key: string): Promise<undefined> {
  return run('readwrite', (store) => store.delete(key))
}

export function clearReceipts(): Promise<undefined> {
  return run('readwrite', (store) => store.clear())
}
