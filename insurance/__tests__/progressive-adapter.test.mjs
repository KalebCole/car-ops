import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  buildAdapterMetadata,
  loadProfile,
  assertProfileFileExists
} from '../adapters/progressive/config.mjs';
import { toCsv, parseCsv } from '../adapters/progressive/csv.mjs';
import { loadSelectors, safeFill } from '../adapters/progressive/browser.mjs';
import { runProgressiveQuoteFlow } from '../adapters/progressive/quote-flow.mjs';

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

class FakeLocator {
  constructor(page, key) {
    this.page = page;
    this.key = key;
  }

  first() {
    return this;
  }

  async fill(value) {
    this.page.fills.push({ key: this.key, value: String(value) });
  }

  async selectOption(value) {
    this.page.selects.push({ key: this.key, value: String(value) });
  }

  async click() {
    this.page.clicks.push(this.key);
  }

  async textContent() {
    return this.page.textByKey[this.key] ?? null;
  }
}

class FakePage {
  constructor({ textByKey = {} } = {}) {
    this.fills = [];
    this.selects = [];
    this.clicks = [];
    this.textByKey = textByKey;
  }

  async goto() {
    return undefined;
  }

  locator(selector) {
    return new FakeLocator(this, `css:${selector}`);
  }

  getByLabel(label) {
    return new FakeLocator(this, `label:${label}`);
  }

  getByText(text) {
    return new FakeLocator(this, `text:${text}`);
  }
}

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

test('parseCsv supports quoted commas, escaped quotes, and embedded newlines', () => {
  const csv = [
    'vin,carrier,notes',
    'VIN1,progressive,"line one, with comma"',
    'VIN2,geico,"escaped ""quote"" and',
    'second line"'
  ].join('\n');

  const parsed = parseCsv(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].notes, 'line one, with comma');
  assert.equal(parsed[1].notes, 'escaped "quote" and\nsecond line');
});

test('selector loader returns expected groups', async () => {
  const selectors = await loadSelectors();
  assert.ok(selectors.start);
  assert.ok(selectors.address);
  assert.ok(selectors.vehicles_all);
});

test('safeFill resolves accessible labels and CSS selectors correctly', async () => {
  const page = new FakePage();
  await safeFill(page, { primary: 'First name', fallbacks: [] }, 'Alex');
  await safeFill(page, { primary: '#zip-input', fallbacks: [] }, '98101');

  assert.ok(page.fills.some((entry) => entry.key === 'label:First name' && entry.value === 'Alex'));
  assert.ok(page.fills.some((entry) => entry.key === 'css:#zip-input' && entry.value === '98101'));
});

test('runProgressiveQuoteFlow uses start page selectors and parses live premium text', async () => {
  const page = new FakePage({
    textByKey: {
      'text:pay in full': '$1,240.00'
    }
  });

  const quote = await runProgressiveQuoteFlow({
    page,
    profile: {
      driver: {
        fullName: 'Alex Driver',
        dateOfBirth: '1990-01-15',
        zip: '98101',
        email: 'buyer+cars@example.com'
      },
      coverage: {
        rentersBundle: false
      }
    },
    vin: '1hgcm82633a004352'
  });

  assert.ok(page.fills.some((entry) => entry.key === 'label:First name' && entry.value === 'Alex'));
  assert.ok(page.fills.some((entry) => entry.key === 'label:Last name' && entry.value === 'Driver'));
  assert.ok(page.fills.some((entry) => entry.key === 'label:Date of birth' && entry.value === '1990-01-15'));
  assert.ok(page.fills.some((entry) => entry.key === 'label:Email address'));
  assert.equal(quote.annualPremium, 1240);
  assert.equal(quote.sixMonthPremium, 620);
});

test('runProgressiveQuoteFlow fails clearly when live premium cannot be parsed', async () => {
  const page = new FakePage();
  await assert.rejects(
    runProgressiveQuoteFlow({
      page,
      profile: {
        driver: {
          fullName: 'Alex Driver',
          dateOfBirth: '1990-01-15',
          zip: '98101',
          email: 'buyer+cars@example.com'
        },
        coverage: {
          rentersBundle: false
        }
      },
      vin: '1hgcm82633a004352'
    }),
    /did not expose a parseable premium/
  );
});

test('runProgressiveQuoteFlow dry-run mode is deterministic', async () => {
  const page = new FakePage();
  const quote = await runProgressiveQuoteFlow({
    page,
    profile: {
      driver: {
        fullName: 'Alex Driver',
        dateOfBirth: '1990-01-15',
        zip: '98101',
        email: 'buyer+cars@example.com'
      },
      coverage: {
        rentersBundle: true
      }
    },
    vin: '1hgcm82633a004352',
    annualPremiumEstimate: 1600,
    dryRun: true
  });

  assert.equal(quote.annualPremium, 1600);
  assert.equal(quote.sixMonthPremium, 800);
  assert.equal(page.fills.length, 0);
});

test('progressive CLI exits non-zero without required vin argument', () => {
  const result = spawnSync(process.execPath, ['insurance/adapters/progressive/index.mjs'], {
    cwd: process.cwd(),
    encoding: 'utf8'
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /Usage:/);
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
