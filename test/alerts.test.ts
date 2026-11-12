import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAlertIds, parseFollowMark } from '../src/alerts/outbox.ts';
import {
  DEFAULT_SITE_URL,
  describeChanges,
  renderAlertEmail,
  renderConfirmationEmail,
  renderFollowEmail,
  siteUrl,
  type OutboxListing,
} from '../src/alerts/render.ts';

const SITE = 'https://example.org';
const TOKEN = '11111111-1111-4111-8111-111111111111';

function listing(overrides: Partial<OutboxListing> = {}): OutboxListing {
  return {
    id: '50000000-0000-4000-8000-000000000001',
    name: null,
    address: 'הנשיא 40',
    city: 'חיפה',
    property_type: 'apartment',
    min_price: '1250000.00',
    auction_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('alert emails', () => {
  it('writes one listing with its price, deadline, link, and the unsubscribe line', () => {
    const email = renderAlertEmail({
      to: 'buyer@example.com',
      name: 'דנה',
      frequency: 'immediate',
      unsubscribeToken: TOKEN,
      listings: [listing()],
      site: SITE,
    });
    assert.equal(email.to, 'buyer@example.com');
    assert.equal(email.subject, 'נכס חדש בכינוס בחיפה: הנשיא 40');
    assert.match(email.body, /^שלום דנה,/);
    assert.match(email.body, /• דירה בחיפה: הנשיא 40/);
    assert.match(email.body, /מחיר מינימום: ₪1,250,000/);
    assert.match(email.body, /מועד אחרון להגשת הצעות: 1\.12\.2026, 12:00/);
    assert.ok(email.body.includes(`${SITE}/properties/50000000-0000-4000-8000-000000000001?utm_source=alert`));
    assert.ok(email.body.includes(`${SITE}/alerts/unsubscribe?token=${TOKEN}`));
    assert.match(email.body, /בכל פעם שמתפרסם נכס חדש/);
  });

  it('groups several listings and names their cities, and hides what is missing', () => {
    const email = renderAlertEmail({
      to: 'b@example.com',
      name: null,
      frequency: 'weekly',
      unsubscribeToken: TOKEN,
      listings: [
        listing(),
        listing({ id: '50000000-0000-4000-8000-000000000002', city: 'עכו', min_price: null, auction_at: null, property_type: 'plot' }),
        listing({ id: '50000000-0000-4000-8000-000000000003', city: 'תל אביב-יפו' }),
      ],
      site: SITE,
    });
    assert.equal(email.subject, '3 נכסים חדשים בכינוס בחיפה, עכו ותל אביב-יפו');
    assert.match(email.body, /^שלום,/);
    assert.match(email.body, /• מגרש בעכו: הנשיא 40\n  לפרטים/);
    assert.match(email.body, /פעם בשבוע/);
  });

  it('refuses an email with no listings', () => {
    assert.throws(() =>
      renderAlertEmail({ to: 'b@example.com', name: null, frequency: 'daily', unsubscribeToken: TOKEN, listings: [], site: SITE }),
    );
  });

  it('writes the confirmation link', () => {
    const email = renderConfirmationEmail({ to: 'b@example.com', name: null, token: 'a'.repeat(64), site: SITE });
    assert.match(email.subject, /אישור הרשמה להתראות/);
    assert.ok(email.body.includes(`${SITE}/alerts/confirm?token=${'a'.repeat(64)}`));
  });

  it('normalizes the site URL and refuses other schemes', () => {
    assert.equal(siteUrl(undefined), DEFAULT_SITE_URL);
    assert.equal(siteUrl('https://kones.example/some/path/'), 'https://kones.example');
    assert.throws(() => siteUrl('javascript:alert(1)'));
  });

  it('reads alert ids from commas and spaces and refuses anything else', () => {
    assert.deepEqual(parseAlertIds([`${TOKEN},${TOKEN.toUpperCase()}`, '22222222-2222-4222-8222-222222222222']), [
      TOKEN,
      '22222222-2222-4222-8222-222222222222',
    ]);
    assert.throws(() => parseAlertIds(['nope']));
    assert.throws(() => parseAlertIds([]));
  });
});

describe('follow emails', () => {
  const item = {
    property_id: '50000000-0000-4000-8000-000000000001',
    name: null,
    address: 'הנשיא 40',
    city: 'חיפה',
    property_type: 'apartment',
  };

  it('describes a new deadline, a lower price, and a closed listing in Hebrew', () => {
    assert.deepEqual(
      describeChanges({
        auction_at: { old: '2026-12-01T10:00:00Z', new: '2026-12-15T10:00:00Z' },
        min_price: { old: 1000000, new: 900000 },
        status: { old: 'active', new: 'closed' },
        unknown_field: { old: 1, new: 2 },
      }),
      [
        'מועד אחרון להגשת הצעות: 15.12.2026, 12:00 (במקום 1.12.2026, 12:00)',
        'מחיר מינימום: ₪900,000 (במקום ₪1,000,000)',
        'סטטוס: נסגר',
      ],
    );
  });

  it('merges updates to one listing and links to stop following', () => {
    const email = renderFollowEmail({
      to: 'dana@example.com',
      name: 'דנה',
      items: [
        { ...item, changes: { min_price: { old: 1000000, new: 950000 } } },
        { ...item, changes: { min_price: { old: 950000, new: 900000 } } },
      ],
      site: SITE,
    });
    assert.equal(email.subject, 'עדכון בנכס שאת/ה עוקב/ת אחריו: הנשיא 40, חיפה');
    assert.equal((email.body.match(/• דירה בחיפה/g) ?? []).length, 1);
    assert.match(email.body, /₪900,000/);
    assert.ok(email.body.includes(`${SITE}/account#following-heading`));
    assert.ok(email.body.includes('utm_source=follow'));
  });

  it('reads a follow mark and refuses anything else', () => {
    assert.deepEqual(parseFollowMark(`${TOKEN}:42`), { userId: TOKEN, upTo: '42' });
    assert.throws(() => parseFollowMark('nope:42'));
    assert.throws(() => parseFollowMark(`${TOKEN}:-1`));
  });
});
