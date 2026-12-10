import { markAlerts, markFollows, parseAlertIds, parseFollowMark } from '../src/alerts/outbox.ts';
import { databaseUrl } from '../src/env.ts';

/**
 * Records what Shalom sent (docs/alerts-plan.md).
 *
 *   npm run alerts:mark -- --sent <alert id>[,<alert id>...]
 *   npm run alerts:mark -- --failed <alert id>[,...] --error "bounced"
 *   npm run alerts:mark -- --follow <user_id>:<up_to_update_id>   # a follow email was sent
 *
 * Use the alert_ids of the email from `npm run alerts:outbox`. A third failure
 * marks an alert failed for good.
 */
const argv = process.argv.slice(2);

function valuesAfter(flag: string): string[] {
  const index = argv.indexOf(flag);
  if (index < 0) return [];
  const values: string[] = [];
  for (const value of argv.slice(index + 1)) {
    if (value.startsWith('--')) break;
    values.push(value);
  }
  return values;
}

try {
  if (argv.includes('--follow')) {
    const marks = valuesAfter('--follow').map(parseFollowMark);
    if (marks.length === 0) throw new Error('--follow needs <user_id>:<up_to_update_id>');
    let total = 0;
    for (const mark of marks) total += await markFollows(databaseUrl(), mark);
    console.log(`${total} follow(s) moved past the sent updates.`);
    process.exit(0);
  }
  const sent = argv.includes('--sent');
  const failed = argv.includes('--failed');
  if (sent === failed) throw new Error('use exactly one of --sent or --failed');
  const ids = parseAlertIds(valuesAfter(sent ? '--sent' : '--failed'));
  const count = sent
    ? await markAlerts(databaseUrl(), { ids, outcome: 'sent' })
    : await markAlerts(databaseUrl(), {
        ids,
        outcome: 'failed',
        error: valuesAfter('--error').join(' ') || 'send failed',
      });
  console.log(`${count} of ${ids.length} alert(s) marked ${sent ? 'sent' : 'failed'}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
