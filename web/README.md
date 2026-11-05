# כונס נדל״ן — web

Hebrew, mobile-first frontend for receiver-sale listings (כונס נכסים). Three screens:

- `/` — active, unarchived properties, soonest auction first. City and property-type chips are built from those listings, with a count on each chip. A group is hidden when it has fewer than two values. An `area` id still filters city-wide or by neighborhood.
- `/properties/[id]` — listing details, a hero image, the lawyer's document, and a mailto link. When the property has coordinates, a small map shows one dot and a זה כאן label. No parcel polygon.
- `/map` — Mapbox map of every active property that has coordinates. One dot each. A tap opens that property's card, and the card links to the property page. Properties without coordinates are omitted. Without `NEXT_PUBLIC_MAPBOX_TOKEN` the page shows a Hebrew placeholder. `/mock/map` redirects here.

Cards and the property page show `image_url` when migration 007 provides one. A missing or broken URL falls back to a per-type illustration. When `image_is_illustrative` is true, the photo is labeled תמונה להמחשה של האזור. The countdown badge uses `days_to_auction` (or a count from `auction_at` before that column exists). `days_left` remains the record-expiry date.
- `/alerts` — sign-up that writes a subscriber and one preference row per selected area

The UI is RTL. Prices use ₪. Dates use `Asia/Jerusalem` and Hebrew formatting. Visual rules live in `DESIGN.md` and `src/app/globals.css`.

## Run

Requires Node.js 20+.

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Unit tests, including document ingest with a mock Supabase client |
| `npm run ingest-documents -- --property-id <uuid> --file <path>` | Upload a local PDF or xlsx with the service role. Requires `SUPABASE_SERVICE_ROLE_KEY`. |

## Data source

There is a small repository in `src/lib/data`. It has two implementations:

- **Supabase**, via `@supabase/supabase-js`, when both env vars below are set. A running production server requires both. `next build` does not call the database; CI passes dummy values.
- **Mock**, typed fixtures in `src/lib/fixtures.ts`, converted from `db/dev/seed.sql`. `normalized_address`, `dedup_key`, and `expires_at` follow the migration triggers: address normalization, the Jerusalem auction date, and `scanned_at` plus 30 days. In the fixture, `scanned_at` is fixed at 1 Oct 2026 06:00 UTC so `days_left` is reproducible. The SQL seed uses `now()` instead. Mocks load only when `NODE_ENV=development` (what `next dev` sets) and `NEXT_PUBLIC_USE_MOCKS=1`.

The server reads the env vars on each request (the names are assembled so the bundler does not inline them). Restart `npm run dev` after changing them.

Next.js does not load `.env.example` on its own:

```bash
cp .env.example .env.local
```

Both Supabase values must be non-empty. If either is missing outside the mock flag above, `getRepository()` throws and the page shows the error screen. A configured project that rejects a call does not fall back to the mock.

Local fixtures:

```bash
NEXT_PUBLIC_USE_MOCKS=1 npm run dev
```

Anon access follows migration `006_rls_public_access.sql`, plus the document view from `012_property_documents.sql`:

- Read `areas`.
- Read `properties` and `properties_with_days_left` only when `status` is `active` and the row is not archived. The view includes `gush`, `helka`, `sub_helka`, `rooms`, `lat`, and `lng`. It does not include `geo_source`, `geo_precision`, or `geocoded_at`. Anon has `SELECT` only on that view and on `receivers_public`. The feed still filters and sorts in the app.
- Read `receivers_public` (`id`, `name`, `law_firm`). Email and phone on `receivers` are not granted. The contact on a listing is `properties.lawyer_email` or `properties.lawyer_phone` (at least one). Anon can read the listing phone the same way it reads the listing email.
- Insert into `subscribers` and `subscriber_preferences`. Anon cannot read those tables back, so the client generates both UUIDs and does not chain `.select()` (or `.delete()`) after the insert. A duplicate email comes back as unique violation `23505`.
- Alerts are not readable.
- Read `property_documents_public` for an approved document on an active, unarchived listing. The view has no email fields, no `extracted_text`, and no `storage_path`. `GET /api/property-documents/[id]` returns a 10-minute signed URL for that same row, or 404. The handler uses `SUPABASE_SERVICE_ROLE_KEY` on the server and does not send the key to the browser.

`npm run ingest-documents` uploads a PDF or xlsx and inserts an unapproved `property_documents` row. The outreach email agent should call `ingestEmailAttachments` in `src/lib/server/property-documents.ts` with a service-role client.

Until migration `011_seed_cleanup` is applied, the hosted project still has the Florentin demo listing, so the feed shows that card. After migrate, that listing and the other demo rows are gone. Signup writes a real row.

### What the mock feed shows

The SQL seed has four listings, and only the Florentin apartment is `active` there. The web mock adds two more active listings so the feed can show cards with different optional fields at the same height: Florentin has גוש, חלקה, תת-חלקה, and 3.5 rooms; a Haifa warehouse has no price, no גוש/חלקה, and no rooms; and an apartment has a long city, address, and law firm. The Haifa house (`new`), the Jerusalem shop (`pending_approval`), and the Beer Sheva plot (`closed`) stay out of the feed. Opening their ids returns 404. `?city=תל אביב-יפו` still includes Florentin; `?type=house` or any other mismatch shows the empty state. A city-wide Tel Aviv `area` id still includes Florentin.

### Alert sign-up

The form requires a name, email, Israeli phone number, and at least one area. Property type and the price range are optional, matching `subscriber_preferences`. Each selected area becomes its own preference row.

On the mock, the rows are kept in memory for the life of the server process and written to the server log as `[receiver-properties] mock subscriber stored`. Restarting the process drops them. Seed emails such as `michal@example.com` are already stored, so a second sign-up with that address is rejected. The success panel is the confirmation; nothing is emailed.
