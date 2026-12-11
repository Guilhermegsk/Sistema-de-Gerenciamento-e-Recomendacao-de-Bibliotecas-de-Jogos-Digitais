/** Armazenamento no navegador. Cada alteração é uma transação, inclusive entre abas. */
export function createBrowserStore(name = 'sgrbj') {
  let opening = null
  function connect() {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('dados')
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); opening = null }
        request.result.onclose = () => { opening = null }
        resolve(request.result)
      }
      request.onerror = () => reject(request.error)
    }).catch(error => { opening = null; throw error })
    return opening
  }
  async function run(mode, keys, action) {
    const database = await connect()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('dados', mode)
      const data = transaction.objectStore('dados')
      const values = {}
      let result, failure = null, waiting = keys.length
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = transaction.onerror = () => reject(failure || transaction.error)
      for (const key of keys) {
        data.get(key).onsuccess = event => {
          values[key] = event.target.result
          if (--waiting) return
          try {
            result = action(values)
            if (mode === 'readwrite') for (const item of keys) if (values[item] !== undefined) data.put(values[item], item)
          } catch (error) { failure = error; transaction.abort() }
        }
      }
    })
  }
  return {
    read: (keys, action) => run('readonly', keys, action),
    /** action recebe { chave: valor }, altera de forma síncrona e tudo é gravado junto; um erro desfaz a alteração. */
    change: (keys, action) => run('readwrite', keys, action),
  }
}

export function createMemoryStore() {
  const data = new Map()
  const load = keys => Object.fromEntries(keys.map(key => [key, structuredClone(data.get(key))]))
  return {
    async read(keys, action) { return action(load(keys)) },
    async change(keys, action) {
      const values = load(keys)
      const result = structuredClone(action(values))
      for (const key of keys) if (values[key] !== undefined) data.set(key, structuredClone(values[key]))
      return result
    },
  }
}
