export type WorkspaceFileKind = "image" | "pdf" | "document" | "other";

export interface WorkspaceFileMeta {
  id: string;
  workspaceId: string;
  name: string;
  mimeType: string;
  size: number;
  addedAt: number;
  kind: WorkspaceFileKind;
  thumbnailDataUrl?: string;
}

export interface WorkspaceFileRecord extends WorkspaceFileMeta {
  blob: Blob;
}

export const MAX_WORKSPACE_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

const DB_NAME = "axiom-workspace-files-db";
const DB_VERSION = 1;
const STORE_NAME = "files";
const WORKSPACE_INDEX = "by-workspace";

const DOCUMENT_EXTS = new Set([
  "doc", "docx", "txt", "md", "rtf", "csv", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "json", "xml",
]);

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Local file storage (IndexedDB) is unavailable in this environment."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex(WORKSPACE_INDEX, "workspaceId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open workspace files database."));
  });
}

function createFileId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `wsfile-${crypto.randomUUID()}`;
  }
  return `wsfile-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function classifyWorkspaceFile(name: string, mimeType: string): WorkspaceFileKind {
  const mime = mimeType.toLowerCase();
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"].includes(ext)) {
    return "image";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (mime.startsWith("text/") || DOCUMENT_EXTS.has(ext)) {
    return "document";
  }
  return "other";
}

function createImageThumbnail(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof URL === "undefined") {
      resolve(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 360;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      } catch {
        resolve(undefined);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(undefined);
    };
    img.src = objectUrl;
  });
}

function stripBlob(record: WorkspaceFileRecord): WorkspaceFileMeta {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    name: record.name,
    mimeType: record.mimeType,
    size: record.size,
    addedAt: record.addedAt,
    kind: record.kind,
    thumbnailDataUrl: record.thumbnailDataUrl,
  };
}

export async function listWorkspaceFiles(workspaceId: string): Promise<WorkspaceFileMeta[]> {
  try {
    const db = await openDb();
    try {
      const rows = await new Promise<WorkspaceFileRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const idx = store.index(WORKSPACE_INDEX);
        const req = idx.getAll(IDBKeyRange.only(workspaceId));
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error ?? new Error("Failed to read workspace files."));
      });
      return rows.map(stripBlob).sort((a, b) => b.addedAt - a.addedAt);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function addWorkspaceFile(workspaceId: string, file: File): Promise<WorkspaceFileMeta> {
  if (file.size > MAX_WORKSPACE_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 50 MB limit for workspace files.`);
  }
  const mimeType = file.type || "application/octet-stream";
  const kind = classifyWorkspaceFile(file.name, mimeType);
  const thumbnailDataUrl =
    kind === "image" && file.type !== "image/svg+xml"
      ? await createImageThumbnail(file)
      : undefined;

  const record: WorkspaceFileRecord = {
    id: createFileId(),
    workspaceId,
    name: file.name || "Untitled file",
    mimeType,
    size: file.size,
    addedAt: Date.now(),
    kind,
    thumbnailDataUrl,
    blob: file,
  };

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed to save "${file.name}".`));
    });
  } finally {
    db.close();
  }
  return stripBlob(record);
}

export async function getWorkspaceFileRecord(id: string): Promise<WorkspaceFileRecord | null> {
  try {
    const db = await openDb();
    try {
      return await new Promise<WorkspaceFileRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => resolve((req.result as WorkspaceFileRecord | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error("Failed to load file."));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteWorkspaceFile(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete file."));
    });
  } finally {
    db.close();
  }
}

export async function deleteAllWorkspaceFiles(workspaceId: string): Promise<void> {
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const idx = store.index(WORKSPACE_INDEX);
        const req = idx.openKeyCursor(IDBKeyRange.only(workspaceId));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to clear workspace files."));
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore cleanup errors
  }
}
