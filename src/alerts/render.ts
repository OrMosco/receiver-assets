/**
 * Alert and confirmation emails as plain Hebrew text (docs/alerts-plan.md).
 *
 * For now Shalom pastes these into the dedicated Gmail mailbox, so they are
 * plain text: a subject and a body, no HTML. Every alert email names the sender,
 * says why it was sent, and carries the unsubscribe link (spam law §30A).
 * No I/O here, so it is unit-tested on its own.
 */

export const DEFAULT_SITE_URL = 'https://receiver-assets.vercel.app';
const BRAND = 'כונס נדל״ן';

export type AlertFrequency = 'immediate' | 'daily' | 'weekly';

export interface OutboxListing {
  id: string;
  name: string | null;
  address: string;
  city: string;
  property_type: string;
  min_price: number | string | null;
  auction_at: string | null;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}

const PROPERTY_TYPES: Record<string, string> = {
  apartment: 'דירה',
  house: 'בית',
  plot: 'מגרש',
  commercial: 'נכס מסחרי',
  other: 'נכס',
};

const FREQUENCY_REASON: Record<AlertFrequency, string> = {
  immediate: 'בכל פעם שמתפרסם נכס חדש',
  daily: 'פעם ביום',
  weekly: 'פעם בשבוע',
};

/** https://example.com, without a trailing slash. Refuses anything that is not http(s). */
export function siteUrl(value: string | undefined): string {
  const raw = value?.trim() || DEFAULT_SITE_URL;
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`SITE_URL must be http(s): ${raw}`);
  return url.origin;
}

function greeting(name: string | null): string {
  return name ? `שלום ${name},` : 'שלום,';
}

function shekel(value: number | string | null): string | null {
  if (value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return `₪${Math.round(number).toLocaleString('en-US')}`;
}

function israelDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function listingLines(listing: OutboxListing, site: string): string[] {
  const type = PROPERTY_TYPES[listing.property_type] ?? 'נכס';
  const lines = [`• ${type} ב${listing.city}: ${listing.name ?? listing.address}`];
  if (listing.name && listing.name !== listing.address) lines.push(`  כתובת: ${listing.address}`);
  const price = shekel(listing.min_price);
  if (price) lines.push(`  מחיר מינימום: ${price}`);
  const deadline = israelDateTime(listing.auction_at);
  if (deadline) lines.push(`  מועד אחרון להגשת הצעות: ${deadline}`);
  lines.push(`  לפרטים: ${site}/properties/${listing.id}?utm_source=alert&utm_medium=email`);
  return lines;
}

function cities(listings: readonly OutboxListing[]): string {
  const unique = [...new Set(listings.map((listing) => listing.city))];
  if (unique.length <= 1) return unique[0] ?? '';
  return `${unique.slice(0, -1).join(', ')} ו${unique[unique.length - 1]}`;
}

export function renderAlertEmail(input: {
  to: string;
  name: string | null;
  frequency: AlertFrequency;
  unsubscribeToken: string;
  listings: readonly OutboxListing[];
  site: string;
}): Email {
  const { listings, site } = input;
  if (listings.length === 0) throw new Error('an alert email needs at least one listing');
  const first = listings[0];
  const subject =
    listings.length === 1
      ? `נכס חדש בכינוס ב${first.city}: ${first.name ?? first.address}`
      : `${listings.length} נכסים חדשים בכינוס ב${cities(listings)}`;
  const intro =
    listings.length === 1 ? 'פורסם נכס חדש בכינוס נכסים באזור שבחרת:' : `פורסמו ${listings.length} נכסים חדשים בכינוס נכסים באזורים שבחרת:`;
  const body = [
    greeting(input.name),
    '',
    intro,
    '',
    ...listings.flatMap((listing) => [...listingLines(listing, site), '']),
    'המידע נלקח ממודעות הכונס. תנאי המכירה המחייבים מופיעים במסמכים של עורך הדין.',
    '',
    '—',
    `קיבלת את המייל הזה כי נרשמת באתר ${BRAND} להתראות ${FREQUENCY_REASON[input.frequency]}.`,
    `להסרה מההתראות: ${site}/alerts/unsubscribe?token=${input.unsubscribeToken}`,
    `${BRAND} · ${site}`,
  ].join('\n');
  return { to: input.to, subject, body };
}

export function renderConfirmationEmail(input: { to: string; name: string | null; token: string; site: string }): Email {
  const body = [
    greeting(input.name),
    '',
    `נרשמת באתר ${BRAND} להתראות על נכסים חדשים בכינוס נכסים.`,
    'כדי שנתחיל לשלוח, צריך לאשר את הכתובת. הקישור פותח דף עם כפתור אישור:',
    '',
    `${input.site}/alerts/confirm?token=${input.token}`,
    '',
    'הקישור תקף לשבעה ימים. אם לא נרשמת, אפשר להתעלם מהמייל הזה ולא יישלחו אליך מיילים נוספים.',
    '',
    '—',
    `${BRAND} · ${input.site}`,
  ].join('\n');
  return { to: input.to, subject: `אישור הרשמה להתראות · ${BRAND}`, body };
}
