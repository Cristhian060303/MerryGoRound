/*
 * Guarda el audio que cargue el usuario en IndexedDB para que siga
 * disponible la próxima vez que abra la página (solo en este navegador).
 */
const DB = 'snowglobe-merry-go-round';
const TIENDA = 'archivos';
const CLAVE = 'audio-v2';   // v2: se ignoran cargas anteriores al audio ajustado

function abrir() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TIENDA);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function operar(modo, fn) {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TIENDA, modo);
    const req = fn(tx.objectStore(TIENDA));
    tx.oncomplete = () => { db.close(); resolve(req?.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

/** @param {Blob} blob  @param {string} nombre */
export function guardarAudio(blob, nombre) {
  return operar('readwrite', (s) => s.put({ blob, nombre }, CLAVE));
}

/** @returns {Promise<{blob: Blob, nombre: string} | undefined>} */
export function leerAudio() {
  return operar('readonly', (s) => s.get(CLAVE)).catch(() => undefined);
}

export function borrarAudio() {
  return operar('readwrite', (s) => s.delete(CLAVE)).catch(() => {});
}
