import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createLeadsStore } from '../lib/leads-store.mjs';

const tempPaths = [];

afterEach(() => {
  while (tempPaths.length) {
    const path = tempPaths.pop();
    rmSync(path, { recursive: true, force: true });
  }
});

function createTempDb() {
  const dir = mkdtempSync(join(tmpdir(), 'car-ops-leads-'));
  tempPaths.push(dir);
  return {
    dir,
    dbPath: join(dir, 'leads.sqlite'),
    jsonPath: join(dir, 'leads.json'),
  };
}

describe('leads store', () => {
  it('upserts listings and reports new entries', () => {
    const { dbPath } = createTempDb();
    const store = createLeadsStore(dbPath);

    const first = store.scan([
      { vin: '5YJ3E1EA7KF123456', listingId: 'abc-1', source: 'Cars.com', price: 32000, listingUrl: 'https://example.com/a' },
    ]);

    assert.equal(first.new.length, 1);
    assert.equal(first.priceDropped.length, 0);

    const second = store.scan([
      { vin: '5YJ3E1EA7KF123456', listingId: 'abc-1', source: 'Cars.com', price: 32000, listingUrl: 'https://example.com/a' },
    ]);

    assert.equal(second.new.length, 0);
    assert.equal(second.unchanged.length, 1);
    store.close();
  });

  it('detects price drops across scans', () => {
    const { dbPath } = createTempDb();
    const store = createLeadsStore(dbPath);

    store.scan([
      { listingId: 'abc-1', source: 'CarMax', price: 29000, listingUrl: 'https://example.com/a' },
    ]);

    const next = store.scan([
      { listingId: 'abc-1', source: 'CarMax', price: 27500, listingUrl: 'https://example.com/a' },
    ]);

    assert.equal(next.priceDropped.length, 1);
    assert.equal(next.priceDropped[0].dropAmount, 1500);
    store.close();
  });

  it('marks listings sold after two missed scans', () => {
    const { dbPath } = createTempDb();
    const store = createLeadsStore(dbPath);

    store.scan([
      { listingId: 'abc-1', source: 'Carvana', price: 24000, listingUrl: 'https://example.com/a' },
    ]);

    store.scan([]);
    const third = store.scan([]);

    assert.equal(third.sold.length, 1);
    const lead = store.getLeadByKey('listingId:abc-1');
    assert.equal(lead?.status, 'sold');
    assert.equal(lead?.missedScans, 2);
    store.close();
  });

  it('exports leads as JSON', () => {
    const { dbPath, jsonPath } = createTempDb();
    const store = createLeadsStore(dbPath);

    store.scan([
      { listingId: 'abc-1', source: 'Carvana', price: 24000, listingUrl: 'https://example.com/a' },
      { listingId: 'abc-2', source: 'CarMax', price: 25000, listingUrl: 'https://example.com/b' },
    ]);

    const exported = store.exportLeadsJson(jsonPath);
    assert.equal(exported.count, 2);

    const parsed = JSON.parse(readFileSync(jsonPath, 'utf-8'));
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].listingKey, 'listingId:abc-1');

    store.close();
  });
});
