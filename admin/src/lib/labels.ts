export const sourceTypes = [
  "newspaper_photo",
  "digital_newspaper",
  "web",
  "lawyer_email",
  "manual",
] as const;
export type SourceType = (typeof sourceTypes)[number];

export const sourceTypeLabels: Record<SourceType, string> = {
  newspaper_photo: "צילום מעיתון",
  digital_newspaper: "עיתון דיגיטלי",
  web: "אתר",
  lawyer_email: "מייל מעורך דין",
  manual: "רישום ידני",
};

export function isSourceType(value: unknown): value is SourceType {
  return typeof value === "string" && (sourceTypes as readonly string[]).includes(value);
}

export const propertyStatusLabels: Record<string, string> = {
  new: "חדש",
  pending_approval: "ממתין לאישור",
  active: "פעיל באתר",
  closed: "נסגר",
  not_relevant: "לא רלוונטי",
};

export const propertyTypeLabels: Record<string, string> = {
  apartment: "דירה",
  house: "בית",
  plot: "מגרש",
  commercial: "מסחרי",
  other: "אחר",
};

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  timeZone: "Asia/Jerusalem",
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

const dateTimeFormat = new Intl.DateTimeFormat("he-IL", {
  timeZone: "Asia/Jerusalem",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** A calendar date column (YYYY-MM-DD) is shown as is, without a time zone shift. */
export function formatDate(value: string | null): string {
  if (!value) return "—";
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return `${Number(plain[3])}.${Number(plain[2])}.${plain[1]}`;
  return dateFormat.format(new Date(value));
}

export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return dateTimeFormat.format(new Date(value));
}
