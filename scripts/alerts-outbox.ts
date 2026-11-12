import { writeFile } from 'node:fs/promises';
import { buildOutbox } from '../src/alerts/outbox.ts';
import { siteUrl } from '../src/alerts/render.ts';
import { databaseUrl } from '../src/env.ts';

/**
 * Emails that are due, for Shalom to send (docs/alerts-plan.md).
 *
 *   npm run alerts:outbox -- --dry-run          # look only: confirmation links show <token>, nothing is written
 *   npm run alerts:outbox -- --out outbox.json  # issues confirmation tokens, writes the emails to a file
 *
 * Alert emails are read-only: record them after sending with `npm run alerts:mark`.
 * A confirmation token is issued here; the next one for that address waits 24 hours,
 * so send every confirmation email in the file.
 */
const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const outIndex = argv.indexOf('--out');
const out = outIndex >= 0 ? argv[outIndex + 1] : undefined;
const limitIndex = argv.indexOf('--limit');
const limit = limitIndex >= 0 ? Number(argv[limitIndex + 1]) : 100;

try {
  if (outIndex >= 0 && !out) throw new Error('--out needs a file name');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('--limit needs a number from 1 to 1000');
  const outbox = await buildOutbox(databaseUrl(), { site: siteUrl(process.env.SITE_URL), dryRun, limit });
  const json = `${JSON.stringify(outbox, null, 2)}\n`;
  if (out) {
    await writeFile(out, json, { mode: 0o600 });
    console.log(
      `${outbox.confirmations.length} confirmation, ${outbox.alerts.length} alert, and ${outbox.follows.length} follow email(s) written to ${out}.`,
    );
  } else {
    process.stdout.write(json);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
