/** Rules shared with migration 012: types, size, and the object name pattern. */

export const MAX_BYTES = 20 * 1024 * 1024;

export const extensionByMime = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
} as const;

export type AllowedMime = keyof typeof extensionByMime;

export const ACCEPT = Object.keys(extensionByMime).join(",");

export function isAllowedMime(value: string): value is AllowedMime {
  return Object.prototype.hasOwnProperty.call(extensionByMime, value);
}

export function isImageMime(value: string | null): boolean {
  return value === "image/jpeg" || value === "image/png" || value === "image/webp";
}

/** Some browsers leave HEIC files untyped. Fall back to the extension. */
export function mimeFromFile(name: string, type: string): string {
  if (type) return type;
  return name.toLowerCase().endsWith(".heic") ? "image/heic" : "";
}

/** YYYY/MM/<sha256>.<ext>, by upload month in UTC. Same name for the same file in the same month. */
export function storagePathFor(sha256: string, mime: AllowedMime, now: Date): string {
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("sha256 must be 64 lowercase hex characters");
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}/${month}/${sha256}.${extensionByMime[mime]}`;
}

export function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function validateFile(file: { name: string; type: string; size: number }): string | null {
  const mime = mimeFromFile(file.name, file.type);
  if (!isAllowedMime(mime)) return "סוג קובץ לא נתמך. אפשר JPG, PNG, WEBP, HEIC או PDF.";
  if (file.size <= 0) return "הקובץ ריק.";
  if (file.size > MAX_BYTES) return "הקובץ גדול מ-20MB.";
  return null;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
