import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateDriverProfile } from '../quote-schema.mjs';

const REQUIRED_CARRIERS = [
  'progressive',
  'geico',
  'state_farm',
  'liberty_mutual',
  'usaa',
  'insurify',
  'the_zebra',
  'manual_broker'
];

test('driver-profile.example.json validates and includes required carriers', async () => {
  const text = await readFile(new URL('../../driver-profile.example.json', import.meta.url), 'utf8');
  const profile = JSON.parse(text);
  const result = validateDriverProfile(profile);

  assert.equal(result.valid, true);

  for (const carrier of REQUIRED_CARRIERS) {
    assert.ok(profile.carriersToShop.includes(carrier));
  }
});

test('validateDriverProfile reports missing coverage fields', () => {
  const profile = {
    driver: {
      fullName: 'Alex Driver',
      dateOfBirth: '1990-01-15',
      zip: '98101',
      email: 'buyer+cars@example.com'
    },
    coverage: {
      bodilyInjury: '100/300'
    },
    carriersToShop: ['progressive']
  };

  const result = validateDriverProfile(profile);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((entry) => entry.includes('coverage.propertyDamage')));
  assert.ok(result.errors.some((entry) => entry.includes('carriersToShop must include "geico"')));
});
