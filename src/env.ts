import { config } from 'dotenv';

config();

const DEFAULT_DATABASE_URL = 'postgres://receiver:receiver@localhost:5432/receiver_assets';

/** Resolves DATABASE_URL, falling back to the docker-compose default. */
export function databaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || DEFAULT_DATABASE_URL;
}
