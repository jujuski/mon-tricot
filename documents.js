"use strict";

// Stockage de fichiers natif au navigateur, sans serveur ni bibliothèque externe.
const MonTricotDocuments = (() => {
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
  const MAX_FILES = 10;
  const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
  async function inspectFile(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > MAX_FILE_BYTES) throw new Error("Choisissez un fichier non vide de 15 Mo maximum.");
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const starts = (...signature) => signature.every((value, index) => bytes[index] === value);
    let type = null;
    if (starts(37, 80, 68, 70, 45)) type = "application/pdf";
    else if (starts(137, 80, 78, 71, 13, 10, 26, 10)) type = "image/png";
    else if (starts(255, 216, 255)) type = "image/jpeg";
    else if (starts(82, 73, 70, 70) && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) type = "image/webp";
    if (!type) throw new Error("Format non reconnu. Ajoutez un PDF ou une image PNG, JPG ou WebP.");
    if (typeof file.name !== "string" || !file.name.trim() || file.name.length > 200) throw new Error("Le nom du fichier doit contenir de 1 à 200 caractères.");
    return { name: file.name.trim(), type, size: file.size };
  }
  function createStore(factory = globalThis.indexedDB) {
    let connection = null;
    async function database() {
      if (!factory) throw new Error("Ce navigateur ne permet pas de conserver les fichiers. Vous pouvez toujours enregistrer vos notes et le lien du patron.");
      if (!connection) connection = new Promise((resolve, reject) => {
        const request = factory.open("mon-tricot.documents", 1);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("files")) request.result.createObjectStore("files", { keyPath: "id" }); };
        request.onerror = () => { connection = null; reject(new Error("Le stockage des documents est indisponible.")); };
        request.onblocked = () => { connection = null; reject(new Error("Fermez les autres fenêtres de Mon Tricot et réessayez.")); };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); connection = null; };
          resolve(db);
        };
      });
      return connection;
    }
    async function transaction(mode, action) {
      const db = await database();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("files", mode);
        let request;
        tx.oncomplete = () => resolve(request?.result);
        tx.onabort = tx.onerror = () => reject(new Error("Impossible d’enregistrer ou de lire le document. Vérifiez l’espace disponible sur cet appareil."));
        try { request = action(tx.objectStore("files")); }
        catch (error) { reject(error); }
      });
    }
    return {
      async put(id, file, type) {
        const blob = file.slice(0, file.size, type);
        await transaction("readwrite", (store) => store.put({ id, blob }));
      },
      async get(id) { return (await transaction("readonly", (store) => store.get(id)))?.blob ?? null; },
      async remove(ids) { if (ids.length) await transaction("readwrite", (store) => { for (const id of ids) store.delete(id); }); }
    };
  }
  return { MAX_FILE_BYTES, MAX_FILES, TYPES, inspectFile, createStore };
})();
if (typeof module !== "undefined" && module.exports) module.exports = MonTricotDocuments;
