// ---------------------------------------------------------
// IndexedDB wrapper for chat history storage
// (Replaces the old localStorage-based history, which was
// limited to ~5-10MB and couldn't reliably hold images.
// IndexedDB can hold hundreds of MB to GB, depending on the
// device's available disk space.)
// ---------------------------------------------------------

const DB_NAME = "axon-chat-db";
const DB_VERSION = 1;
const STORE_NAME = "chats";

let dbInstance = null;

function openChatDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      resolve(dbInstance);
    };

    request.onerror = (event) => {
      console.error("Failed to open IndexedDB", event.target.error);
      reject(event.target.error);
    };
  });
}

// Get every saved chat, most recently updated first
async function dbGetAllChats() {
  try {
    const db = await openChatDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        const chats = request.result || [];
        chats.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        resolve(chats);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error("dbGetAllChats failed", err);
    return [];
  }
}

// Create or overwrite a chat entry
async function dbSaveChat(chat) {
  try {
    const db = await openChatDB();
    chat.updatedAt = Date.now();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(chat);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error("dbSaveChat failed", err);
    return false;
  }
}

async function dbGetChat(id) {
  try {
    const db = await openChatDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error("dbGetChat failed", err);
    return null;
  }
}

async function dbDeleteChat(id) {
  try {
    const db = await openChatDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error("dbDeleteChat failed", err);
    return false;
  }
}

// ---------------------------------------------------------
// One-time migration: move any existing localStorage history
// into IndexedDB, then clear the old localStorage key.
// ---------------------------------------------------------
async function migrateLocalStorageHistoryIfNeeded() {
  const old = localStorage.getItem("aura-history") || localStorage.getItem("axon-history");
  if (!old) return;

  try {
    const oldChats = JSON.parse(old);
    for (const chat of oldChats) {
      await dbSaveChat(chat);
    }
    localStorage.removeItem("aura-history");
    localStorage.removeItem("axon-history");
    console.log(`Migrated ${oldChats.length} chat(s) from localStorage to IndexedDB.`);
  } catch (err) {
    console.error("History migration failed", err);
  }
}