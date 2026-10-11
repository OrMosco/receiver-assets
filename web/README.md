# נכסים בכינוס — web

Hebrew, mobile-first frontend for receiver-sale listings (כונס נכסים). Three screens:

- `/` — active, unarchived properties, soonest auction first, filtered by area and property type
- `/properties/[id]` — listing details, the lawyer's document, and a mailto link
- `/alerts` — sign-up that writes a subscriber and one preference row per selected area

The UI is RTL. Prices use ₪. Dates use `Asia/Jerusalem` and Hebrew formatting.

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

## Data source

There is a small repository in `src/lib/data`. It has two implementations:

- **Mock** (default). Typed fixtures in `src/lib/fixtures.ts`, converted from `db/seed.sql`. `normalized_address`, `dedup_key`, and `expires_at` follow the migration triggers: address normalization, the Jerusalem auction date, and `scanned_at` plus 30 days. In the fixture, `scanned_at` is fixed at 1 Oct 2026 06:00 UTC so `days_left` is reproducible. The SQL seed uses `now()` instead.
- **Supabase**, via `@supabase/supabase-js`, when both env vars below are set.

The server reads the env vars on each request (they are not inlined at build time). Restart `npm run dev` after changing them. A rebuild is not required for `next start` either.

```bash
cp .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
```

Both must be non-empty. If either is missing, the app stays on the mock.

The Supabase client:

- selects `properties_with_days_left` where `status = active` and `is_archived = false`, then applies the area and type filters
- selects `areas` and `receivers`
- inserts into `subscribers` (`preferred_channel` email) and `subscriber_preferences` (one row per area, with the optional type and price range)

Migrations in this repo do not enable RLS, and there is no anon key checked in. Apply them from the repo root (`npm run setup`) before pointing the app at a project. Until policies allow the anon role to read those relations and insert subscribers, a configured project returns an error. The app does **not** silently fall back to the mock when the vars are set and the request fails.

### What the mock feed shows

The seed has four listings. Only the Florentin apartment is `active`, so the feed shows that one card. The Haifa house (`new`), the Jerusalem shop (`pending_approval`), and the Beer Sheva plot (`closed`) stay out of the feed. Opening their ids returns 404. A city-wide Tel Aviv filter still includes Florentin; חיפה, a house filter, or any other mismatch shows the empty state.

### Alert sign-up

The form requires a name, email, Israeli phone number, and at least one area. Property type and the price range are optional, matching `subscriber_preferences`. Each selected area becomes its own preference row.

On the mock, the rows are kept in memory for the life of the server process and written to the server log as `[receiver-properties] mock subscriber stored`. Restarting the process drops them. Seed emails such as `michal@example.com` are already stored, so a second sign-up with that address is rejected. The success panel is the confirmation; nothing is emailed.
