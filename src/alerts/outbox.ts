import type pg from 'pg';
import { withClient } from '../connection.ts';
import {
  renderAlertEmail,
  renderConfirmationEmail,
  renderFollowEmail,
  type AlertFrequency,
  type Email,
  type FollowItem,
  type OutboxListing,
} from './render.ts';

/**
 * The bot-run send loop (docs/alerts-plan.md):
 *   1. Bobo: `npm run alerts:outbox` builds the emails that are due.
 *   2. Shalom sends each one from the dedicated mailbox.
 *   3. Bobo: `npm run alerts:mark -- --sent <alert ids>` (or --failed).
 * The same functions will back a scheduled sender once there is a domain.
 */

export interface ConfirmationItem {
  subscriber_id: string;
  email: Email;
}

export interface AlertItem {
  subscriber_id: string;
  alert_ids: string[];
  email: Email;
}

/** Changes on followed listings (migration 025). Record with `alerts:mark -- --follow <user_id>:<up_to_update_id>`. */
export interface FollowEmailItem {
  user_id: string;
  up_to_update_id: string;
  email: Email;
}

export interface Outbox {
  generated_at: string;
  dry_run: boolean;
  confirmations: ConfirmationItem[];
  alerts: AlertItem[];
  follows: FollowEmailItem[];
}

/**
 * Builds the outbox. Alert emails are read-only. Confirmation emails issue a
 * new token, which is a write (the hash and the send time), unless dryRun:
 * then the link shows a placeholder and nothing changes.
 */
export async function buildOutbox(
  connectionString: string,
  options: { site: string; dryRun: boolean; limit: number; now?: Date },
): Promise<Outbox> {
  return withClient(connectionString, async (client) => {
    const now = options.now ?? new Date();
    const confirmations = await confirmationItems(client, options, now);
    const alerts = await alertItems(client, options, now);
    const follows = await followItems(client, options);
    return { generated_at: now.toISOString(), dry_run: options.dryRun, confirmations, alerts, follows };
  });
}

async function confirmationItems(
  client: pg.Client,
  options: { site: string; dryRun: boolean; limit: number },
  now: Date,
): Promise<ConfirmationItem[]> {
  const { rows } = await client.query<{ subscriber_id: string; email: string; name: string | null }>(
    'SELECT subscriber_id, email, name FROM confirmation_outbox($1, $2)',
    [now, options.limit],
  );
  const items: ConfirmationItem[] = [];
  for (const row of rows) {
    let token = '<token>';
    if (!options.dryRun) {
      const issued = await client.query<{ token: string | null }>(
        'SELECT issue_subscriber_confirmation($1) AS token',
        [row.subscriber_id],
      );
      const value = issued.rows[0]?.token;
      if (!value) continue;
      token = value;
    }
    items.push({
      subscriber_id: row.subscriber_id,
      email: renderConfirmationEmail({ to: row.email, name: row.name, token, site: options.site }),
    });
  }
  return items;
}

async function alertItems(
  client: pg.Client,
  options: { site: string; limit: number },
  now: Date,
): Promise<AlertItem[]> {
  const { rows } = await client.query<{
    subscriber_id: string;
    email: string;
    name: string | null;
    frequency: AlertFrequency;
    unsubscribe_token: string;
    alert_ids: string[];
    listings: OutboxListing[];
  }>(
    `SELECT subscriber_id, email, name, frequency::text AS frequency, unsubscribe_token, alert_ids, listings
     FROM alert_outbox($1, $2)`,
    [now, options.limit],
  );
  return rows.map((row) => ({
    subscriber_id: row.subscriber_id,
    alert_ids: row.alert_ids,
    email: renderAlertEmail({
      to: row.email,
      name: row.name,
      frequency: row.frequency,
      unsubscribeToken: row.unsubscribe_token,
      listings: row.listings,
      site: options.site,
    }),
  }));
}

async function followItems(client: pg.Client, options: { site: string; limit: number }): Promise<FollowEmailItem[]> {
  const { rows } = await client.query<{
    user_id: string;
    email: string;
    name: string | null;
    up_to_update_id: string;
    items: FollowItem[];
  }>('SELECT user_id, email, name, up_to_update_id::text AS up_to_update_id, items FROM follow_outbox($1)', [
    options.limit,
  ]);
  return rows.map((row) => ({
    user_id: row.user_id,
    up_to_update_id: row.up_to_update_id,
    email: renderFollowEmail({ to: row.email, name: row.name, items: row.items, site: options.site }),
  }));
}

/** "<user id>:<up_to_update_id>" from the outbox file. */
export function parseFollowMark(value: string): { userId: string; upTo: string } {
  const match = /^([0-9a-f-]{36}):(\d{1,18})$/i.exec(value.trim());
  if (!match || !UUID.test(match[1])) throw new Error(`not a follow mark: ${value} (expected <user_id>:<up_to_update_id>)`);
  return { userId: match[1].toLowerCase(), upTo: match[2] };
}

export async function markFollows(connectionString: string, mark: { userId: string; upTo: string }): Promise<number> {
  return withClient(connectionString, async (client) => {
    const result = await client.query<{ count: number }>('SELECT mark_follows_sent($1, $2::bigint) AS count', [
      mark.userId,
      mark.upTo,
    ]);
    return Number(result.rows[0]?.count ?? 0);
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "id1,id2 id3" into uuids. Throws on anything that is not a uuid. */
export function parseAlertIds(values: readonly string[]): string[] {
  const ids = values.flatMap((value) => value.split(/[\s,]+/)).filter(Boolean);
  const bad = ids.filter((id) => !UUID.test(id));
  if (bad.length > 0) throw new Error(`not alert ids: ${bad.join(', ')}`);
  if (ids.length === 0) throw new Error('no alert ids');
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}

export async function markAlerts(
  connectionString: string,
  input: { ids: string[]; outcome: 'sent' } | { ids: string[]; outcome: 'failed'; error: string },
): Promise<number> {
  return withClient(connectionString, async (client) => {
    const result =
      input.outcome === 'sent'
        ? await client.query<{ count: number }>('SELECT mark_alerts_sent($1::uuid[]) AS count', [input.ids])
        : await client.query<{ count: number }>('SELECT mark_alerts_failed($1::uuid[], $2) AS count', [
            input.ids,
            input.error,
          ]);
    return Number(result.rows[0]?.count ?? 0);
  });
}
