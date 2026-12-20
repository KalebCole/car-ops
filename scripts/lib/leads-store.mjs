import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function normalizeVin(vin) {
  if (!vin) return null;
  const normalized = String(vin).trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

function deriveListingKey(listing) {
  const vin = normalizeVin(listing.vin);
  if (vin) return `vin:${vin}`;

  const listingId = listing.listingId ? String(listing.listingId).trim() : '';
  if (listingId) return `listingId:${listingId}`;

  const source = String(listing.source ?? '').trim().toLowerCase();
  const listingUrl = String(listing.listingUrl ?? listing.link ?? '').trim();
  if (!listingUrl) {
    throw new Error('Each listing requires vin, listingId, or listingUrl/link');
  }

  const fingerprint = createHash('sha256')
    .update(`${source}|${listingUrl}`)
    .digest('hex')
    .slice(0, 20);
  return `url:${fingerprint}`;
}

function nowIso() {
  return new Date().toISOString();
}

function cloneListing(listing) {
  return {
    listingKey: listing.listing_key,
    vin: listing.vin,
    listingId: listing.listing_id,
    source: listing.source,
    title: listing.title,
    dealer: listing.dealer,
    price: listing.price,
    listingUrl: listing.listing_url,
    status: listing.status,
    missedScans: listing.missed_scans,
    firstSeenAt: listing.first_seen_at,
    lastSeenAt: listing.last_seen_at,
    lastChangedAt: listing.last_changed_at,
  };
}

export class LeadsStore {
  constructor(dbPath) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS leads (
        listing_key TEXT PRIMARY KEY,
        vin TEXT,
        listing_id TEXT,
        source TEXT,
        title TEXT,
        dealer TEXT,
        price INTEGER,
        listing_url TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        missed_scans INTEGER NOT NULL DEFAULT 0,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        last_changed_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
      CREATE INDEX IF NOT EXISTS idx_leads_vin ON leads(vin);
      CREATE INDEX IF NOT EXISTS idx_leads_listing_id ON leads(listing_id);
    `);

    this.selectByKey = this.db.prepare('SELECT * FROM leads WHERE listing_key = ?');
    this.selectAll = this.db.prepare('SELECT * FROM leads ORDER BY status, last_seen_at DESC');
    this.selectActive = this.db.prepare("SELECT * FROM leads WHERE status = 'active'");
    this.insertLead = this.db.prepare(`
      INSERT INTO leads (
        listing_key, vin, listing_id, source, title, dealer, price, listing_url,
        status, missed_scans, first_seen_at, last_seen_at, last_changed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)
    `);
    this.updateSeen = this.db.prepare(`
      UPDATE leads
      SET vin = ?, listing_id = ?, source = ?, title = ?, dealer = ?, price = ?, listing_url = ?,
          status = 'active', missed_scans = 0, last_seen_at = ?, last_changed_at = ?
      WHERE listing_key = ?
    `);
    this.bumpMissed = this.db.prepare(`
      UPDATE leads
      SET missed_scans = missed_scans + 1,
          status = CASE WHEN missed_scans + 1 >= 2 THEN 'sold' ELSE status END,
          last_changed_at = ?
      WHERE listing_key = ? AND status != 'sold'
    `);
  }

  close() {
    this.db.close();
  }

  getLeadByKey(listingKey) {
    const row = this.selectByKey.get(listingKey);
    return row ? cloneListing(row) : null;
  }

  listLeads() {
    return this.selectAll.all().map(cloneListing);
  }

  exportLeadsJson(outputPath) {
    const leads = this.listLeads();
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(leads, null, 2)}\n`, 'utf-8');
    return { outputPath, count: leads.length };
  }

  scan(listings, options = {}) {
    const scanTime = options.scanTime ?? nowIso();
    const seenKeys = new Set();
    const summary = {
      new: [],
      priceDropped: [],
      unchanged: [],
      sold: [],
    };

    for (const listing of listings) {
      const listingKey = deriveListingKey(listing);
      seenKeys.add(listingKey);

      const vin = normalizeVin(listing.vin);
      const listingId = listing.listingId ? String(listing.listingId) : null;
      const source = listing.source ? String(listing.source) : null;
      const title = listing.title ? String(listing.title) : null;
      const dealer = listing.dealer ? String(listing.dealer) : null;
      const price = Number.isFinite(Number(listing.price)) ? Number(listing.price) : null;
      const listingUrl = listing.listingUrl ? String(listing.listingUrl) : (listing.link ? String(listing.link) : null);

      const existing = this.selectByKey.get(listingKey);
      if (!existing) {
        this.insertLead.run(
          listingKey,
          vin,
          listingId,
          source,
          title,
          dealer,
          price,
          listingUrl,
          scanTime,
          scanTime,
          scanTime,
        );
        summary.new.push({ listingKey, vin, listingId, price });
        continue;
      }

      if (
        existing.price != null &&
        price != null &&
        Number(price) < Number(existing.price)
      ) {
        summary.priceDropped.push({
          listingKey,
          previousPrice: Number(existing.price),
          price: Number(price),
          dropAmount: Number(existing.price) - Number(price),
        });
      } else {
        summary.unchanged.push({ listingKey, price });
      }

      this.updateSeen.run(
        vin,
        listingId,
        source,
        title,
        dealer,
        price,
        listingUrl,
        scanTime,
        scanTime,
        listingKey,
      );
    }

    const activeRows = this.selectActive.all();
    for (const row of activeRows) {
      if (seenKeys.has(row.listing_key)) continue;
      const before = row.missed_scans;
      this.bumpMissed.run(scanTime, row.listing_key);
      if (before + 1 >= 2) {
        summary.sold.push({ listingKey: row.listing_key });
      }
    }

    return summary;
  }
}

export function createLeadsStore(dbPath) {
  return new LeadsStore(dbPath);
}
