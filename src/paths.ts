import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const migrationsDir = path.join(projectRoot, 'migrations');
export const seedFile = path.join(projectRoot, 'db', 'dev', 'seed.sql');
