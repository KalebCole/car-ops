import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseInventory, formatInventory, replaceInventory } from '../lib/markdown.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, 'fixtures');

async function loadFixture(name) {
  return readFile(join(fixturesDir, name), 'utf-8');
}

describe('parseInventory', () => {
  it('should parse inventory table with 3 listings', async () => {
    const md = await loadFixture('sample-candidate.md');
    const result = parseInventory(md);

    assert.equal(result.listings.length, 3);
    assert.match(result.header, /^## Live Inventory/);
    assert.match(result.summary, /\*\*Total listings found:\*\*/);

    // First listing
    const first = result.listings[0];
    assert.equal(first.num, 1);
    assert.equal(first.year, 2023);
    assert.equal(first.trim, 'Sport');
    assert.equal(first.price, 29995);
    assert.equal(first.miles, 27652);
    assert.equal(first.dealer, 'Rairdon Honda of Burien');
    assert.equal(first.source, 'Cars.com');
    assert.equal(first.link, 'https://www.cars.com/vehicledetail/abc123/');

    // Second listing
    const second = result.listings[1];
    assert.equal(second.year, 2024);
    assert.equal(second.trim, 'Sport Touring');
    assert.equal(second.price, 33450);
    assert.equal(second.miles, 12300);
    assert.equal(second.dealer, 'Honda of Kirkland');
    assert.equal(second.source, 'AutoTrader');

    // Third listing with K suffix miles
    const third = result.listings[2];
    assert.equal(third.year, 2022);
    assert.equal(third.trim, 'EX-L');
    assert.equal(third.price, 26800);
    assert.equal(third.miles, 52000);
    assert.equal(third.dealer, 'CarMax Renton');
    assert.equal(third.source, 'CarMax');
  });

  it('should parse empty inventory with 0 listings', async () => {
    const md = await loadFixture('sample-candidate-empty.md');
    const result = parseInventory(md);

    assert.equal(result.listings.length, 0);
    assert.match(result.header, /^## Live Inventory/);
  });

  it('should handle N/A prices and miles', async () => {
    const md = await loadFixture('sample-candidate-na.md');
    const result = parseInventory(md);

    assert.equal(result.listings.length, 3);

    // First listing: N/A price
    const first = result.listings[0];
    assert.equal(first.price, null);
    assert.equal(first.miles, 8500);

    // Second listing: normal values
    const second = result.listings[1];
    assert.equal(second.price, 28750);
    assert.equal(second.miles, 35200);

    // Third listing: N/A price and N/A miles
    const third = result.listings[2];
    assert.equal(third.price, null);
    assert.equal(third.miles, null);
  });
});

describe('formatInventory', () => {
  it('should write inventory table from listings', () => {
    const listings = [
      { year: 2023, trim: 'Sport', price: 29995, miles: 27652, dealer: 'Honda of Burien', source: 'Cars.com', link: 'https://example.com/1' },
      { year: 2024, trim: 'EX-L', price: 33450, miles: 12300, dealer: 'Honda of Kirkland', source: 'AutoTrader', link: 'https://example.com/2' },
    ];
    const date = new Date(2026, 1, 13); // Feb 13, 2026

    const output = formatInventory(listings, date);

    assert.match(output, /^## Live Inventory \(Bend 200mi, Feb 13, 2026\)/);
    assert.match(output, /\| 1 \| 2023 \| Sport \| \$29,995 \| 27,652 \| Honda of Burien \| Cars\.com \| \[View\]/);
    assert.match(output, /\| 2 \| 2024 \| EX-L \| \$33,450 \| 12,300 \| Honda of Kirkland \| AutoTrader \| \[View\]/);
    assert.match(output, /\*\*Total listings found:\*\* 2 across 2 sources/);
    assert.match(output, /\*\*Price range:\*\* \$29,995 - \$33,450/);
  });

  it('should write empty inventory note when 0 listings', () => {
    const date = new Date(2026, 1, 13);
    const output = formatInventory([], date);

    assert.match(output, /^## Live Inventory \(Bend 200mi, Feb 13, 2026\)/);
    assert.match(output, /No listings found within 200mi of Bend/);
    assert.ok(!output.includes('| # |'), 'Should not contain table header');
  });

  it('should handle N/A prices in formatted output', () => {
    const listings = [
      { year: 2024, trim: 'Sport', price: null, miles: 8500, dealer: 'Carvana', source: 'Carvana', link: 'https://example.com/1' },
    ];
    const date = new Date(2026, 1, 13);
    const output = formatInventory(listings, date);

    assert.match(output, /\| N\/A \|/);
  });
});

describe('replaceInventory', () => {
  it('should replace only the Live Inventory section', async () => {
    const md = await loadFixture('sample-candidate.md');
    const newSection = formatInventory([], new Date(2026, 1, 13));

    const result = replaceInventory(md, newSection);

    // Notes section should still be present
    assert.match(result, /## Notes/);
    assert.match(result, /The 2023\+ models got a full redesign/);

    // Old inventory data should be gone
    assert.ok(!result.includes('Rairdon Honda of Burien'), 'Old listing should be removed');
    assert.ok(!result.includes('$29,995'), 'Old price should be removed');

    // New inventory section should be present
    assert.match(result, /No listings found within 200mi of Bend/);

    // Pros/Cons should still be present
    assert.match(result, /## Pros/);
    assert.match(result, /## Cons/);

    // Overall score should still be present
    assert.match(result, /## Overall Score: 7\.2\/10/);
  });

  it('should preserve content before and after inventory', async () => {
    const md = await loadFixture('sample-candidate.md');
    const listings = [
      { year: 2025, trim: 'Touring', price: 35000, miles: 5000, dealer: 'Test Dealer', source: 'Test', link: 'https://test.com' },
    ];
    const newSection = formatInventory(listings, new Date(2026, 1, 13));
    const result = replaceInventory(md, newSection);

    // Check header is still there
    assert.match(result, /# 2022-2025 Honda CR-V Hybrid/);

    // Check new listing is present
    assert.match(result, /Test Dealer/);
    assert.match(result, /\$35,000/);

    // Check Notes section follows
    assert.match(result, /## Notes/);
    assert.match(result, /Sport Touring trim is recommended/);
  });
});

describe('date formatting', () => {
  it('should format header date as "Bend 200mi, MMM DD, YYYY"', () => {
    const date = new Date(2026, 1, 13); // Feb 13, 2026
    const output = formatInventory([], date);
    assert.match(output, /Bend 200mi, Feb 13, 2026/);
  });

  it('should handle different months correctly', () => {
    const date = new Date(2026, 11, 25); // Dec 25, 2026
    const output = formatInventory([], date);
    assert.match(output, /Bend 200mi, Dec 25, 2026/);
  });
});
