export const FAVORITES_STORAGE_KEY = "receiver-favorites";

export function parseFavoriteIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(parsed.filter((item): item is string => typeof item === "string" && item.length > 0)),
    ];
  } catch {
    return [];
  }
}

export function nextFavoriteIds(current: readonly string[], id: string): string[] {
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}
