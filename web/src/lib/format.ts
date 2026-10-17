const shekel = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  maximumFractionDigits: 0,
});

const shekelWithAgorot = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormat = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

export function formatShekel(value: number): string {
  const hasAgorot = Math.round(value * 100) % 100 !== 0;
  return (hasAgorot ? shekelWithAgorot : shekel).format(value);
}

export function formatSqm(value: number): string {
  return `${numberFormat.format(value)} מ״ר`;
}

export function formatShekelPerSqm(value: number): string {
  return `${formatShekel(value)} למ״ר`;
}

const dateTimeFormat = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jerusalem",
});

const shortDateTimeFormat = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jerusalem",
});

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jerusalem",
});

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

export function formatShortDateTime(iso: string): string {
  return shortDateTimeFormat.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function formatRelative(iso: string, now = Date.now()): string {
  const deltaMs = now - new Date(iso).getTime();
  if (!Number.isFinite(deltaMs)) return "";
  const minutes = Math.round(deltaMs / 60_000);
  if (minutes < 1) return "עכשיו";
  if (minutes === 1) return "לפני דקה";
  if (minutes < 60) return `לפני ${minutes} דקות`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return "לפני שעה";
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.round(hours / 24);
  if (days === 1) return "לפני יום";
  return `לפני ${days} ימים`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function mailtoHref(email: string | null, subject: string): string | null {
  if (!email || !EMAIL_PATTERN.test(email)) return null;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`;
}

const PHONE_PATTERN = /^\+?[\d\s()\-]{6,23}\d$/;

/** `tel:` link for a published lawyer phone. Returns null when the value is not dialable. */
export function telHref(phone: string | null): string | null {
  if (!phone || !PHONE_PATTERN.test(phone.trim())) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  const compact = phone.trim().replace(/[^\d+]/g, "");
  return `tel:${compact}`;
}

export function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}
