import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildAdapterMetadata,
  loadProfile,
  assertProfileFileExists
} from '../adapters/progressive/config.mjs';
import { toCsv, parseCsv } from '../adapters/progressive/csv.mjs';
import { loadSelectors } from '../adapters/progressive/browser.mjs';

const ADAPTER_FILES = [
  'insurance/adapters/progressive/index.mjs',
  'insurance/adapters/progressive/browser.mjs',
  'insurance/adapters/progressive/config.mjs',
  'insurance/adapters/progressive/csv.mjs',
  'insurance/adapters/progressive/quote-flow.mjs',
  'insurance/adapters/progressive/self-heal.mjs',
  'insurance/adapters/progressive/vin-scraper.mjs',
  'insurance/adapters/progressive/selectors.json',
  'insurance/adapters/progressive/resolutions.json'
];

test('adapter metadata is exported as required', () => {
  const metadata = buildAdapterMetadata();
  assert.deepEqual(metadata, {
    id: 'progressive',
    mode: 'playwright-cdp',
    supportsBundleComparison: true
  });
});

test('loadProfile reads a local profile path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'progressive-profile-'));
  const profilePath = join(dir, 'driver-profile.local.json');

  await writeFile(profilePath, JSON.stringify({
    driver: {
      fullName: 'Alex Driver',
      dateOfBirth: '1990-01-15',
      zip: '98101',
      email: 'buyer+cars@example.com'
    },
    coverage: {
      bodilyInjury: '100/300',
      propertyDamage: '100',
      uninsuredMotorist: '100/300',
      comprehensiveDeductible: 500,
      collisionDeductible: 500,
      rentalReimbursement: true,
      roadsideAssistance: true,
      rentersBundle: true
    },
    carriersToShop: [
      'progressive',
      'geico',
      'state_farm',
      'liberty_mutual',
      'usaa',
      'insurify',
      'the_zebra',
      'manual_broker'
    ]
  }), 'utf8');

  const loaded = await loadProfile(profilePath);
  assert.equal(loaded.path, profilePath);
  assert.equal(loaded.profile.driver.fullName, 'Alex Driver');
});

test('missing local profile returns helpful error', async () => {
  await assert.rejects(
    assertProfileFileExists('/tmp/this-profile-file-does-not-exist.json'),
    /needs a local driver profile/
  );
});

test('csv helpers serialize and parse rows', () => {
  const rows = [
    {
      vin: 'VIN123',
      carrier: 'progressive',
      sourceType: 'direct',
      sixMonthPremium: 600,
      annualPremium: 1200,
      coverageTier: 'standard',
      bundledWithRentersOrHome: true,
      quotedAt: '2026-01-01T00:00:00.000Z',
      notes: 'clean quote'
    }
  ];

  const csv = toCsv(rows);
  const parsed = parseCsv(csv);

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].vin, 'VIN123');
  assert.equal(parsed[0].carrier, 'progressive');
});

test('selector loader returns expected groups', async () => {
  const selectors = await loadSelectors();
  assert.ok(selectors.start);
  assert.ok(selectors.address);
  assert.ok(selectors.vehicles_all);
});

test('adapter files contain no obvious hardcoded personal data literals', async () => {
  const bannedSnippets = [
    'gmail.com',
    '@yahoo.com',
    '@hotmail.com',
    '123 main st',
    '01/01/1980',
    'coverage gap',
    'credit score'
  ];

  for (const file of ADAPTER_FILES) {
    const text = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
    const lowerText = text.toLowerCase();
    for (const snippet of bannedSnippets) {
      assert.equal(
        lowerText.includes(snippet),
        false,
        `Unexpected personal data marker in ${file}: ${snippet}`
      );
    }
  }
});
