export type FolderPermissionMode = "read" | "readwrite";
export type FolderPermissionState = "granted" | "denied" | "prompt";
export type DesktopOS = "mac" | "windows" | "other";

export interface SynthDefaultPaths {
  mac: string;
  windows: string;
}

export const DEFAULT_SYNTH_PRESET_PATHS: Record<string, SynthDefaultPaths> = {
  serum: {
    mac: "/Library/Audio/Presets/Xfer Records/Serum Presets/Presets/User",
    windows: "%USERPROFILE%\\Documents\\Xfer\\Serum Presets\\Presets\\User",
  },
  "serum 2": {
    mac: "/Library/Audio/Presets/Xfer Records/Serum Presets/Presets/User",
    windows: "%USERPROFILE%\\Documents\\Xfer\\Serum Presets\\Presets\\User",
  },
  "analog lab": {
    mac: "/Library/Arturia/Presets/Analog Lab V/User",
    windows: "C:\\ProgramData\\Arturia\\Presets\\Analog Lab V\\User",
  },
  "analog lab v": {
    mac: "/Library/Arturia/Presets/Analog Lab V/User",
    windows: "C:\\ProgramData\\Arturia\\Presets\\Analog Lab V\\User",
  },
  "analog lab pro": {
    mac: "/Library/Arturia/Presets/Analog Lab V/User",
    windows: "C:\\ProgramData\\Arturia\\Presets\\Analog Lab V\\User",
  },
  vital: {
    mac: "~/Music/Vital/User/Presets",
    windows: "%USERPROFILE%\\Documents\\Vital\\User\\Presets",
  },
  sylenth1: {
    mac: "~/Library/Application Support/LennarDigital/Sylenth1/SoundBanks",
    windows: "%USERPROFILE%\\Documents\\LennarDigital\\Sylenth1\\SoundBanks",
  },
  pigments: {
    mac: "/Library/Arturia/Presets/Pigments/User",
    windows: "C:\\ProgramData\\Arturia\\Presets\\Pigments\\User",
  },
  omnisphere: {
    mac: "~/Library/Application Support/Spectrasonics/STEAM/Omnisphere/Settings Library/Patches/User",
    windows: "C:\\ProgramData\\Spectrasonics\\STEAM\\Omnisphere\\Settings Library\\Patches\\User",
  },
  diva: {
    mac: "~/Library/Audio/Presets/u-he/Diva",
    windows: "%USERPROFILE%\\Documents\\u-he\\Diva.data\\UserPresets\\Diva",
  },
  "massive x": {
    mac: "~/Documents/Native Instruments/User Content/Massive X",
    windows: "%USERPROFILE%\\Documents\\Native Instruments\\User Content\\Massive X",
  },
  "phase plant": {
    mac: "~/Library/Audio/Presets/Kilohearts/Phase Plant",
    windows: "%USERPROFILE%\\Documents\\Kilohearts\\Phase Plant\\User Presets",
  },
  spire: {
    mac: "~/Library/Application Support/RevealSound/Banks",
    windows: "%USERPROFILE%\\AppData\\Roaming\\RevealSound\\Banks",
  },
};

export function detectDesktopOS(): DesktopOS {
  if (typeof navigator === "undefined") return "other";
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = (nav.userAgentData?.platform || navigator.platform || "").toLowerCase();
  const ua = (navigator.userAgent || "").toLowerCase();

  if (platform.includes("win") || ua.includes("windows")) {
    return "windows";
  }
  if (platform.includes("mac") || ua.includes("mac os") || ua.includes("macintosh")) {
    return "mac";
  }
  return "other";
}

export function getDefaultSynthPresetPath(
  synth: string,
  os: DesktopOS
): string | null {
  const key = synth.trim().toLowerCase();
  const entry = DEFAULT_SYNTH_PRESET_PATHS[key];
  if (!entry) return null;
  return os === "windows" ? entry.windows : entry.mac;
}

export interface SynthDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: {
    mode?: FolderPermissionMode;
  }) => Promise<FolderPermissionState>;
  requestPermission?: (descriptor?: {
    mode?: FolderPermissionMode;
  }) => Promise<FolderPermissionState>;
}

export interface StoredSynthFolder {
  synth: string;
  folderName: string;
  handle: SynthDirectoryHandle;
  updatedAt: number;
}

export type SavePresetToFolderResult =
  | { saved: true; path: string }
  | {
      saved: false;
      reason: "unsupported" | "unlinked" | "permission_denied" | "error";
    };

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: FolderPermissionMode;
    startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos";
  }) => Promise<SynthDirectoryHandle>;
}

const DB_NAME = "virtual_presets_synth_folders";
const STORE_NAME = "synth_folders";
const DB_VERSION = 1;

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as DirectoryPickerWindow;
  return (
    "showDirectoryPicker" in window &&
    typeof win.showDirectoryPicker === "function" &&
    typeof window.indexedDB !== "undefined"
  );
}

export function sanitizePathSegment(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\.\.+/g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return cleaned || fallback;
}

function openSynthFoldersDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "synth" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open Synth Folders database"));
  });
}

export async function saveSynthFolderHandle(
  synth: string,
  handle: SynthDirectoryHandle
): Promise<StoredSynthFolder> {
  const db = await openSynthFoldersDb();
  const key = synth.trim();
  const record: StoredSynthFolder = {
    synth: key,
    folderName: handle.name || key,
    handle,
    updatedAt: Date.now(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to save synth folder"));
    };
  });
}

export async function getSynthFolderHandle(
  synth: string
): Promise<SynthDirectoryHandle | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return null;
  }
  try {
    const db = await openSynthFoldersDb();
    const key = synth.trim();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const result = req.result as StoredSynthFolder | undefined;
        db.close();
        resolve(result?.handle ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error("Failed to read synth folder"));
      };
    });
  } catch {
    return null;
  }
}

export async function listSynthFolders(): Promise<Record<string, StoredSynthFolder>> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return {};
  }
  try {
    const db = await openSynthFoldersDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredSynthFolder[] | undefined) ?? [];
        const map: Record<string, StoredSynthFolder> = {};
        for (const row of rows) {
          if (row?.synth && row.handle) {
            map[row.synth] = row;
          }
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error("Failed to list synth folders"));
      };
    });
  } catch {
    return {};
  }
}

export async function removeSynthFolderHandle(synth: string): Promise<void> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return;
  }
  const db = await openSynthFoldersDb();
  const key = synth.trim();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to remove synth folder"));
    };
  });
}

export async function pickAndSaveSynthFolder(
  synth: string
): Promise<StoredSynthFolder | null> {
  if (!isFileSystemAccessSupported()) {
    throw new Error("File System Access API is not supported in this browser");
  }
  const win = window as DirectoryPickerWindow;
  try {
    const handle = await win.showDirectoryPicker!({
      mode: "readwrite",
      startIn: "documents",
    });
    return await saveSynthFolderHandle(synth, handle);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return null;
    }
    throw err;
  }
}

export async function ensureSynthFolderPermission(
  synth: string,
  onRequestingPermission?: () => void
): Promise<FolderPermissionState | "unlinked" | "unsupported"> {
  if (!isFileSystemAccessSupported()) {
    return "unsupported";
  }

  try {
    const handle = await getSynthFolderHandle(synth);
    if (!handle) {
      return "unlinked";
    }

    let permission: FolderPermissionState = "granted";
    if (typeof handle.queryPermission === "function") {
      permission = await handle.queryPermission({ mode: "readwrite" });
    }
    if (permission !== "granted" && typeof handle.requestPermission === "function") {
      onRequestingPermission?.();
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    return permission;
  } catch {
    return "denied";
  }
}

export async function savePresetToSynthFolder({
  synth,
  packName,
  fileName,
  fileUrl,
  onRequestingPermission,
}: {
  synth: string;
  packName: string;
  fileName: string;
  fileUrl: string;
  onRequestingPermission?: () => void;
}): Promise<SavePresetToFolderResult> {
  if (!isFileSystemAccessSupported()) {
    return { saved: false, reason: "unsupported" };
  }

  try {
    const handle = await getSynthFolderHandle(synth);
    if (!handle) {
      return { saved: false, reason: "unlinked" };
    }

    let permission: FolderPermissionState = "granted";
    if (typeof handle.queryPermission === "function") {
      permission = await handle.queryPermission({ mode: "readwrite" });
    }
    if (permission !== "granted" && typeof handle.requestPermission === "function") {
      onRequestingPermission?.();
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    if (permission !== "granted") {
      return { saved: false, reason: "permission_denied" };
    }

    const response = await fetch(fileUrl);
    if (!response.ok) {
      return { saved: false, reason: "error" };
    }
    const blob = await response.blob();

    const vpDir = await handle.getDirectoryHandle("Virtual Presets", { create: true });
    const safePackName = sanitizePathSegment(packName, "General");
    const packDir = await vpDir.getDirectoryHandle(safePackName, { create: true });
    const safeFileName = sanitizePathSegment(fileName, "preset");

    const fileHandle = await packDir.getFileHandle(safeFileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (writeErr) {
      try {
        await writable.abort();
      } catch {}
      throw writeErr;
    }

    return {
      saved: true,
      path: `${synth} / Virtual Presets / ${safePackName}`,
    };
  } catch {
    return { saved: false, reason: "error" };
  }
}
