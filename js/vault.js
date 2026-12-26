/**
 * Local IndexedDB Audio Safety Vault.
 * Saves every recording locally so long sessions or network blips
 * never lose spoken audio or transcripts.
 */

const DB_NAME = 'steadyvoice_vault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local vault.'));
  });
}

export async function saveRecording(entry) {
  const db = await openDatabase();
  const record = {
    id: entry.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: entry.createdAt || Date.now(),
    langCode: entry.langCode || 'en-US',
    engine: entry.engine || 'browser',
    mode: entry.mode || 'raw',
    durationSec: entry.durationSec || 0,
    sizeBytes: entry.audioBlob ? entry.audioBlob.size : (entry.sizeBytes || 0),
    mimeType: entry.audioBlob ? entry.audioBlob.type : (entry.mimeType || 'audio/webm'),
    audioBlob: entry.audioBlob || null,
    transcript: entry.transcript || '',
    rawTranscript: entry.rawTranscript || entry.transcript || '',
    status: entry.status || 'saved'
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error || new Error('Failed to save recording locally.'));
  });
}

export async function listRecordings(limit = 30) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      const items = (request.result || []).sort((a, b) => b.createdAt - a.createdAt);
      resolve(items.slice(0, limit));
    };
    request.onerror = () => reject(request.error || new Error('Failed to read local vault.'));
  });
}

export async function getRecording(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Recording not found.'));
  });
}

export async function updateRecording(id, patch) {
  const existing = await getRecording(id);
  if (!existing) return null;
  return saveRecording({ ...existing, ...patch, id });
}

export async function deleteRecording(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to delete recording.'));
  });
}

export async function clearVault() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to clear local vault.'));
  });
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
