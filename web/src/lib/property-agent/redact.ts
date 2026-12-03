/** Published professional contacts that may stay in the model context. */
export type AllowedContact = {
  emails?: readonly string[];
  phones?: readonly string[];
};

function digitRun(value: string) {
  return value.replace(/\D/gu, "");
}

function allowedPhone(candidate: string, allowed: readonly string[]) {
  const digits = digitRun(candidate);
  if (digits.length < 7) return true;
  return allowed.some((phone) => {
    const known = digitRun(phone);
    return known.length >= 7 && (known === digits || known.endsWith(digits.slice(-7)) || digits.endsWith(known.slice(-7)));
  });
}

function allowedEmail(candidate: string, allowed: readonly string[]) {
  return allowed.some((email) => email.toLowerCase() === candidate.toLowerCase());
}

/**
 * Strip owner/debtor identifiers from text before it reaches the model.
 * Published receiver/lawyer emails and phones from the listing are kept.
 */
export function redactPrivateParties(text: string, allowed: AllowedContact = {}) {
  const emails = allowed.emails ?? [];
  const phones = allowed.phones ?? [];
  let out = text;
  out = out.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gu, (match) => (
    allowedEmail(match, emails) ? match : "[אימייל הוסתר]"
  ));
  out = out.replace(/(?:\+972|972)?[\s-]*0?\d(?:[\s().-]*\d){6,14}/gu, (match) => (
    allowedPhone(match, phones) ? match : "[טלפון הוסתר]"
  ));
  out = out.replace(/(?:תעודת\s*זהות|ת[.\s"״]*ז[.\s"״]*)[:\s־-]*\d{5,9}/gu, "[מזהה הוסתר]");
  out = out.replace(/(?:שם\s+)?(?:ה?חייב(?:ים)?|ה?בעלים)\s*[:]\s*[^\n.]{1,80}/gu, "[פרט פרטי הוסתר]");
  return out;
}

/** True when a short extra/label looks like private-party data and should be dropped. */
export function looksPrivate(text: string) {
  return /(?:^|[\s,])(?:ה?חייב(?:ים)?|ה?בעלים|תעודת זהות|ת[.\s"״]*ז)(?:$|[\s,:])/u.test(text)
    || /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/u.test(text)
    || /(?:\+972|972)?[\s-]*0?\d(?:[\s().-]*\d){6,14}/u.test(text);
}
