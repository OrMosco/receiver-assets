/** Pull "3.5 חדרים" or "3 חדרים" out of a listing name. A comma decimal becomes a dot. */
export function roomsFromName(name: string | null): string | null {
  const match = name?.match(/(\d+(?:[.,]\d)?)\s*חדרים/);
  if (!match?.[1]) return null;
  return `${match[1].replace(",", ".")} חדרים`;
}
