-- DEV ONLY. Not applied by `npm run migrate` or `npm run setup`.
-- Load with `ALLOW_DEV_SEED=1 npm run seed` against a development database.
-- `scripts/seed.ts` refuses when NODE_ENV=production, even if the flag is set.
-- Safe to run more than once: each insert skips rows whose id is already present.
-- The active Florentin apartment alerts מיכל (Tel Aviv, apartments, up to 2,000,000).
-- The closed Beer Sheva plot stays visible until `npm run archive`.
-- Fixed ids below are the seed markers removed by migrations/011_seed_cleanup.sql.

INSERT INTO areas (id, city, neighborhood)
SELECT v.id, v.city, v.neighborhood
FROM (
  VALUES
    ('10000000-0000-4000-8000-000000000001'::uuid, 'תל אביב-יפו', NULL::text),
    ('10000000-0000-4000-8000-000000000002'::uuid, 'תל אביב-יפו', 'פלורנטין'),
    ('10000000-0000-4000-8000-000000000003'::uuid, 'ירושלים', NULL),
    ('10000000-0000-4000-8000-000000000004'::uuid, 'חיפה', NULL),
    ('10000000-0000-4000-8000-000000000005'::uuid, 'באר שבע', NULL)
) AS v(id, city, neighborhood)
WHERE NOT EXISTS (SELECT 1 FROM areas existing WHERE existing.id = v.id);

INSERT INTO receivers (id, name, law_firm, email, phone)
SELECT v.id, v.name, v.law_firm, v.email, v.phone
FROM (
  VALUES
    (
      '20000000-0000-4000-8000-000000000001'::uuid,
      $$עו"ד דנה לוי$$,
      $$לוי, חדד ושות'$$,
      'dana@levi-law.example',
      '03-1234567'
    ),
    (
      '20000000-0000-4000-8000-000000000002'::uuid,
      $$עו"ד אמיר חדד$$,
      $$חדד ושות'$$,
      'amir@hadad-law.example',
      '04-7654321'
    )
) AS v(id, name, law_firm, email, phone)
WHERE NOT EXISTS (SELECT 1 FROM receivers existing WHERE existing.id = v.id);

-- Demo subscribers count as confirmed (migration 020) so the seed shows an alert.
INSERT INTO subscribers (
  id, name, email, phone, preferred_channel, subscription_status,
  email_confirmed_at, consent_version, consented_at
)
SELECT
  v.id,
  v.name,
  v.email,
  v.phone,
  v.preferred_channel::contact_channel,
  v.subscription_status::subscription_status,
  now(),
  'dev-seed',
  now()
FROM (
  VALUES
    (
      '30000000-0000-4000-8000-000000000001'::uuid,
      'מיכל אברהם',
      'michal@example.com',
      '052-1111111',
      'email',
      'active'
    ),
    (
      '30000000-0000-4000-8000-000000000002'::uuid,
      'יונתן מזרחי',
      'yonatan@example.com',
      '054-2222222',
      'whatsapp',
      'active'
    ),
    (
      '30000000-0000-4000-8000-000000000003'::uuid,
      'נועה ברק',
      'noa@example.com',
      '050-3333333',
      'sms',
      'paused'
    )
) AS v(id, name, email, phone, preferred_channel, subscription_status)
WHERE NOT EXISTS (SELECT 1 FROM subscribers existing WHERE existing.id = v.id);

INSERT INTO subscriber_preferences (id, subscriber_id, area_id, property_type, max_price)
SELECT
  '40000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'apartment',
  2000000
WHERE NOT EXISTS (
  SELECT 1 FROM subscriber_preferences WHERE id = '40000000-0000-4000-8000-000000000001'
);

INSERT INTO subscriber_preferences (id, subscriber_id, area_id)
SELECT
  '40000000-0000-4000-8000-000000000002',
  '30000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000004'
WHERE NOT EXISTS (
  SELECT 1 FROM subscriber_preferences WHERE id = '40000000-0000-4000-8000-000000000002'
);

INSERT INTO subscriber_preferences (id, subscriber_id, address)
SELECT
  '40000000-0000-4000-8000-000000000003',
  '30000000-0000-4000-8000-000000000002',
  'הרצל 15, חיפה'
WHERE NOT EXISTS (
  SELECT 1 FROM subscriber_preferences WHERE id = '40000000-0000-4000-8000-000000000003'
);

INSERT INTO subscriber_preferences (id, subscriber_id, area_id)
SELECT
  '40000000-0000-4000-8000-000000000004',
  '30000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000003'
WHERE NOT EXISTS (
  SELECT 1 FROM subscriber_preferences WHERE id = '40000000-0000-4000-8000-000000000004'
);

INSERT INTO properties (
  id,
  lawyer_email,
  law_firm,
  name,
  address,
  city,
  property_type,
  area_id,
  size_sqm,
  min_price,
  auction_at,
  market_comparison,
  avg_price_per_sqm,
  recommended_bid,
  receiver_id,
  document_url,
  status
)
SELECT
  v.id,
  v.lawyer_email,
  v.law_firm,
  v.name,
  v.address,
  v.city,
  v.property_type::property_type,
  v.area_id,
  v.size_sqm,
  v.min_price,
  v.auction_at,
  v.market_comparison,
  v.avg_price_per_sqm,
  v.recommended_bid,
  v.receiver_id,
  v.document_url,
  v.status::property_status
FROM (
  VALUES
    (
      '50000000-0000-4000-8000-000000000001'::uuid,
      'dana@levi-law.example',
      $$לוי, חדד ושות'$$,
      'דירת 3 חדרים בפלורנטין',
      'הרצל 12, פלורנטין, תל אביב-יפו',
      'תל אביב-יפו',
      'apartment',
      '10000000-0000-4000-8000-000000000002'::uuid,
      78::numeric,
      1450000::numeric,
      timestamptz '2026-11-15 11:00:00+02',
      'עסקאות דומות בפלורנטין נסגרו ב-1.6 עד 1.9 מיליון ש״ח',
      20500::numeric,
      1500000::numeric,
      '20000000-0000-4000-8000-000000000001'::uuid,
      'https://example.com/docs/florentin-herzl-12.pdf',
      'active'
    ),
    (
      '50000000-0000-4000-8000-000000000002'::uuid,
      'amir@hadad-law.example',
      $$חדד ושות'$$,
      'בית פרטי על הכרמל',
      'הנשיא 40, חיפה',
      'חיפה',
      'house',
      '10000000-0000-4000-8000-000000000004'::uuid,
      160::numeric,
      2300000::numeric,
      timestamptz '2026-11-20 10:00:00+02',
      NULL,
      18000::numeric,
      2200000::numeric,
      '20000000-0000-4000-8000-000000000002'::uuid,
      'https://example.com/docs/haifa-hanasi-40.pdf',
      'new'
    ),
    (
      '50000000-0000-4000-8000-000000000003'::uuid,
      'dana@levi-law.example',
      $$לוי, חדד ושות'$$,
      'חנות ברחוב יפו',
      'יפו 20, ירושלים',
      'ירושלים',
      'commercial',
      '10000000-0000-4000-8000-000000000003'::uuid,
      55::numeric,
      980000::numeric,
      timestamptz '2026-12-01 12:00:00+02',
      NULL,
      NULL::numeric,
      NULL::numeric,
      '20000000-0000-4000-8000-000000000001'::uuid,
      NULL,
      'pending_approval'
    ),
    (
      '50000000-0000-4000-8000-000000000004'::uuid,
      'amir@hadad-law.example',
      $$חדד ושות'$$,
      'מגרש בשכונה ד',
      'רחוב הכלניות, באר שבע',
      'באר שבע',
      'plot',
      '10000000-0000-4000-8000-000000000005'::uuid,
      420::numeric,
      640000::numeric,
      timestamptz '2026-10-01 09:00:00+03',
      NULL,
      NULL::numeric,
      NULL::numeric,
      '20000000-0000-4000-8000-000000000002'::uuid,
      NULL,
      'closed'
    )
) AS v(
  id,
  lawyer_email,
  law_firm,
  name,
  address,
  city,
  property_type,
  area_id,
  size_sqm,
  min_price,
  auction_at,
  market_comparison,
  avg_price_per_sqm,
  recommended_bid,
  receiver_id,
  document_url,
  status
)
WHERE NOT EXISTS (SELECT 1 FROM properties existing WHERE existing.id = v.id);
