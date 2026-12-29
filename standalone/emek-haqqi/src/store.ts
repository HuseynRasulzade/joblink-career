import { emptyDb, normalizeDb, type Db } from "./lib/model";

declare global {
  interface Window {
    // The desktop shell keeps the data in a file of the user's folder (electron/preload.cjs); in a plain browser the page's storage is used.
    appStore?: { load(): Promise<string | null>; save(text: string): Promise<boolean>; info(): Promise<{ path: string; backups: string }> };
  }
}
const KEY = "emek-haqqi-db";

export async function loadDb(): Promise<{ db: Db; error: string }> {
  let text: string | null = null;
  try {
    text = window.appStore ? await window.appStore.load() : window.localStorage.getItem(KEY);
  } catch {
    return { db: emptyDb(), error: "Məlumat faylı oxunmadı." };
  }
  if (!text) return { db: emptyDb(), error: "" };
  try {
    return { db: normalizeDb(JSON.parse(text)), error: "" };
  } catch {
    // A damaged file is never overwritten: saving stays off until the user decides (see App).
    return { db: emptyDb(), error: "Məlumat faylı zədələnib. Ehtiyat nüsxələr «Ayarlar» bölməsində göstərilən qovluqdadır; avtomatik yadda saxlama söndürülüb." };
  }
}
export async function saveDb(db: Db): Promise<void> {
  const text = JSON.stringify(db);
  if (window.appStore) await window.appStore.save(text);
  else window.localStorage.setItem(KEY, text);
}
