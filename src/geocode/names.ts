/**
 * Folds Hebrew punctuation (geresh, gershayim, quotes, hyphens, dots), spacing,
 * and full versus defective spelling: "קריית" and "קרית", "תקווה" and "תקוה"
 * compare equal.
 */
export function normalizePlaceName(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"׳״`.,\-–—()]/g, ' ')
    .replace(/וו/g, 'ו')
    .replace(/יי/g, 'י')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Exact match after normalizing, or one name contained in the other (3+ characters). */
export function placeNamesMatch(city: string, candidate: string): boolean {
  const left = normalizePlaceName(city);
  const right = normalizePlaceName(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = shorter === left ? right : left;
  if (shorter.length < 3) return false;
  return ` ${longer} `.includes(` ${shorter} `);
}
