// Modified for 3Dash Shared, see CHANGES.md
import { SERVER_MODE, deleteServerModel, getServerModel, saveServerModel } from './serverApi';

/**
 * IndexedDB helper for storing large assets (GLB model).
 * DB: "appart3d", object store: "assets", key: "model"
 */

const DB_NAME = 'appart3d';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const MODEL_KEY = 'model';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveModel(blob: Blob): Promise<void> {
  if (SERVER_MODE) return saveServerModel(blob);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, MODEL_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function getModel(): Promise<Blob | null> {
  if (SERVER_MODE) return getServerModel();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(MODEL_KEY);
    req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export async function deleteModel(): Promise<void> {
  if (SERVER_MODE) return deleteServerModel();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(MODEL_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
