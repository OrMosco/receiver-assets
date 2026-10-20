import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertDevSeedAllowed } from '../src/seed.ts';

describe('dev seed guard', () => {
  it('requires ALLOW_DEV_SEED=1 outside production', () => {
    assert.throws(
      () => assertDevSeedAllowed({ NODE_ENV: 'development' }),
      /ALLOW_DEV_SEED=1/,
    );
    assert.doesNotThrow(() =>
      assertDevSeedAllowed({ NODE_ENV: 'development', ALLOW_DEV_SEED: '1' }),
    );
  });

  it('refuses production even when the flag is set', () => {
    assert.throws(
      () => assertDevSeedAllowed({ NODE_ENV: 'production', ALLOW_DEV_SEED: '1' }),
      /NODE_ENV=production/,
    );
  });

  it('treats an unset NODE_ENV as non-production and still requires the flag', () => {
    assert.throws(() => assertDevSeedAllowed({}), /ALLOW_DEV_SEED=1/);
    assert.doesNotThrow(() => assertDevSeedAllowed({ ALLOW_DEV_SEED: '1' }));
  });
});
