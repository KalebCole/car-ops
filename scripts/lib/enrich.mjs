/**
 * enrich.mjs - Deal-quality enrichment for car listings.
 *
 * For each listing from `car search`, adds deal-quality signals:
 * - wrongBrand:     Is the car a trade-in at a different-brand dealer?
 * - dealerType:     "online" | "franchise" | "independent"
 * - daysOnLot:      How long the listing has been active (scraped)
 * - priceHistory:   Array of {date, price} snapshots over time
 * - priceDropCount: Number of price decreases in history
 *
 * @module enrich
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..', '..');
const DEFAULT_PRICE_HISTORY_PATH = join(PROJECT_ROOT, 'data', 'price-history.json');

// Major auto brands for franchise detection
const MAJOR_BRANDS = [
  'Toyota', 'Honda', 'Hyundai', 'Kia', 'Ford', 'Chevrolet', 'Chevy',
  'Nissan', 'Subaru', 'Mazda', 'Volkswagen', 'VW', 'BMW', 'Mercedes',
  'Audi', 'Lexus', 'Acura', 'Infiniti', 'Genesis', 'Volvo', 'Jeep',
  'Dodge', 'Ram', 'Chrysler', 'Buick', 'GMC', 'Cadillac', 'Lincoln',
  'Tesla', 'Rivian', 'Lucid', 'Porsche', 'Land Rover', 'Jaguar',
  'Mitsubishi', 'Alfa Romeo', 'Fiat', 'Mini', 'Polestar',
];

// Sources that are online-only (not brand dealerships)
const ONLINE_SOURCES = ['CarMax', 'Carvana', 'Facebook'];

/**
 * Enrich listings with deal-quality signals.
 *
 * @param {Array<object>} listings - Array of listing objects from car search
 * @param {object} [options]
 * @param {import('playwright').Browser} [options.browser] - Playwright browser for scraping
 * @param {boolean} [options.skipCached=false] - Skip listings enriched within 24h
 * @param {string} [options.priceHistoryPath] - Path to price-history.json
 * @param {boolean} [options.verbose=false] - Verbose logging
 * @returns {Promise<Array<object>>} Listings with enrichment fields added
 */
export async function enrichListings(listings, options = {}) {
  const {
    browser = null,
    skipCached = false,
    priceHistoryPath = DEFAULT_PRICE_HISTORY_PATH,
    verbose = false,
  } = options;

  const log = (msg) => process.stderr.write(`[enrich] ${msg}\n`);
  const vlog = (msg) => { if (verbose) process.stderr.write(`  [enrich] ${msg}\n`); };

  // Load or initialize price history
  const priceHistory = loadPriceHistory(priceHistoryPath);
  const today = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"

  // Create browser context if we have a browser instance
  let context = null;
  let page = null;
  if (browser) {
    context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36',
      viewport: { width: 1920, height: 1080 },
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });
    page = await context.newPage();
  }

  log(`Enriching ${listings.length} listings...`);

  const enriched = [];
  let scraped = 0;
  let cached = 0;
  let skipped = 0;

  for (const listing of listings) {
    const listingId = listing.id || generateListingId(listing);

    // Check skip-cached: if listing was enriched within last 24h, reuse
    if (skipCached && isCachedRecently(priceHistory, listingId)) {
      vlog(`Cached: ${listing.title || listingId}`);
      cached++;
      // Update today's price snapshot first so priceHistory reflects latest price
      addPriceSnapshot(priceHistory, listingId, today, listing.price);
      const cachedEnrichment = priceHistory[listingId]?.enrichment || {};
      enriched.push({
        ...listing,
        ...cachedEnrichment,
        priceHistory: buildPriceHistoryArray(priceHistory, listingId),
        priceDropCount: countPriceDrops(priceHistory, listingId),
      });
      continue;
    }

    // 1. Wrong-brand detection (no scraping)
    const wrongBrand = detectWrongBrand(listing);

    // 2. Dealer type detection (no scraping)
    const dealerType = detectDealerType(listing);

    // 3. Days on lot (scraping if browser available)
    let daysOnLot = null;
    const listingUrl = listing.listingUrl || listing.link;
    const source = listing.source || '';

    if (page && listingUrl && canScrapeDaysOnLot(source)) {
      try {
        daysOnLot = await scrapeDaysOnLot(page, listingUrl, source, vlog);
        scraped++;
      } catch (err) {
        vlog(`Failed to scrape days-on-lot for ${listingUrl}: ${err.message}`);
        skipped++;
      }
    } else if (!canScrapeDaysOnLot(source)) {
      vlog(`Skipping days-on-lot for ${source} listing (not available)`);
    }

    // 4. Price history tracking
    addPriceSnapshot(priceHistory, listingId, today, listing.price);

    const priceHistoryArray = buildPriceHistoryArray(priceHistory, listingId);
    const priceDropCount = countPriceDrops(priceHistory, listingId);

    // Store enrichment results alongside price history for caching
    const enrichment = { wrongBrand, dealerType, daysOnLot };
    priceHistory[listingId] = priceHistory[listingId] || {};
    priceHistory[listingId].enrichment = enrichment;
    priceHistory[listingId].lastEnriched = today;

    enriched.push({
      ...listing,
      ...enrichment,
      priceHistory: priceHistoryArray,
      priceDropCount,
    });
  }

  // Clean up browser resources
  if (page) await page.close();
  if (context) await context.close();

  // Save updated price history
  savePriceHistory(priceHistoryPath, priceHistory);

  log(`Done: ${enriched.length} enriched, ${scraped} scraped, ${cached} cached, ${skipped} scrape-failures`);

  return enriched;
}

// ── Wrong-brand detection ──────────────────────────────────────────────────

/**
 * Detect if a listing is at a dealer that sells a different brand.
 * Trade-in vehicles at wrong-brand dealers are strong lowball signals.
 */
function detectWrongBrand(listing) {
  const source = (listing.source || '').toLowerCase();

  // Online sources are not brand dealerships
  if (ONLINE_SOURCES.some(s => source.includes(s.toLowerCase()))) {
    return false;
  }

  const make = (listing.make || '').toLowerCase();
  const dealerBrand = listing.dealerBrand || '';
  const dealer = listing.dealer || '';

  // If we have an explicit dealerBrand field, use it
  if (dealerBrand) {
    return !dealerBrand.toLowerCase().includes(make) && make.length > 0;
  }

  // Fall back to parsing dealer name for the make
  if (make && dealer) {
    return !dealer.toLowerCase().includes(make);
  }

  // Can't determine - default to false
  return false;
}

// ── Dealer type detection ──────────────────────────────────────────────────

/**
 * Classify the dealer type based on source and dealer name.
 * Returns "online", "franchise", or "independent".
 */
function detectDealerType(listing) {
  const source = (listing.source || '').toLowerCase();

  // Online sources
  if (ONLINE_SOURCES.some(s => source.includes(s.toLowerCase()))) {
    return 'online';
  }

  const dealer = (listing.dealer || '').toLowerCase();

  // Check if dealer name contains a major auto brand
  for (const brand of MAJOR_BRANDS) {
    if (dealer.includes(brand.toLowerCase())) {
      return 'franchise';
    }
  }

  // Also check common franchise patterns: "AutoNation", "Penske", "Hendrick", etc.
  const franchisePatterns = [
    'autonation', 'penske', 'hendrick', 'lithia', 'sonic',
    'group 1', 'larry h. miller', 'sewell', 'galpin',
  ];
  for (const pat of franchisePatterns) {
    if (dealer.includes(pat)) {
      return 'franchise';
    }
  }

  return 'independent';
}

// ── Days-on-lot scraping ───────────────────────────────────────────────────

/**
 * Determine if a source supports days-on-lot scraping.
 */
function canScrapeDaysOnLot(source) {
  const s = (source || '').toLowerCase();
  // CarMax, Carvana, and Facebook don't expose days on lot
  if (s.includes('carmax') || s.includes('carvana') || s.includes('facebook')) {
    return false;
  }
  return true;
}

/**
 * Scrape days-on-lot from a listing's detail page.
 *
 * @param {import('playwright').Page} page
 * @param {string} url - Detail page URL
 * @param {string} source - Listing source
 * @param {Function} vlog - Verbose logger
 * @returns {Promise<number|null>}
 */
async function scrapeDaysOnLot(page, url, source, vlog) {
  vlog(`Scraping days-on-lot: ${url}`);

  await page.goto(url, { timeout: 15_000, waitUntil: 'domcontentloaded' });

  // Give the page a moment for JS rendering
  await page.waitForTimeout(2000);

  const pageText = await page.evaluate(() => document.body.innerText);

  // Cars.com: "X days on Cars.com"
  // Dealer sites: "X days in stock", "X days on market", "Listed X days ago"
  const patterns = [
    /(\d+)\s*days?\s*(?:on|at)\s*Cars\.com/i,
    /(\d+)\s*days?\s*(?:in\s*stock|on\s*(?:the\s*)?market|on\s*lot)/i,
    /listed\s*(\d+)\s*days?\s*ago/i,
    /on\s*(?:the\s*)?lot\s*(?:for\s*)?(\d+)\s*days?/i,
    /(\d+)\s*days?\s*(?:on\s*)?site/i,
  ];

  for (const pattern of patterns) {
    const match = pageText.match(pattern);
    if (match) {
      const days = parseInt(match[1], 10);
      if (days >= 0 && days < 1000) { // sanity check
        vlog(`  Found: ${days} days on lot`);
        return days;
      }
    }
  }

  vlog('  Days-on-lot not found on page');
  return null;
}

// ── Price history management ───────────────────────────────────────────────

/**
 * Load price history from disk.
 * Schema: { "listing-id": { snapshots: [{date, price}], enrichment: {...}, lastEnriched: "YYYY-MM-DD" } }
 */
function loadPriceHistory(filePath) {
  try {
    if (existsSync(filePath)) {
      const raw = readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    process.stderr.write(`[enrich] Warning: Could not load price history: ${err.message}\n`);
  }
  return {};
}

/**
 * Save price history to disk, creating directories as needed.
 */
function savePriceHistory(filePath, data) {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

/**
 * Add a price snapshot for a listing. Only adds if the date is new or price changed.
 */
function addPriceSnapshot(priceHistory, listingId, date, price) {
  if (price == null) return;

  if (!priceHistory[listingId]) {
    priceHistory[listingId] = { snapshots: [] };
  }
  if (!priceHistory[listingId].snapshots) {
    priceHistory[listingId].snapshots = [];
  }

  const snapshots = priceHistory[listingId].snapshots;

  // Don't add duplicate entries for the same date
  const existing = snapshots.find(s => s.date === date);
  if (existing) {
    // Update price if different
    existing.price = price;
    return;
  }

  snapshots.push({ date, price });

  // Keep sorted by date
  snapshots.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Build the priceHistory array for output (just date/price pairs).
 */
function buildPriceHistoryArray(priceHistory, listingId) {
  const entry = priceHistory[listingId];
  if (!entry || !entry.snapshots || entry.snapshots.length === 0) {
    return [];
  }
  return entry.snapshots.map(s => ({ date: s.date, price: s.price }));
}

/**
 * Count the number of unique price decreases in a listing's history.
 */
function countPriceDrops(priceHistory, listingId) {
  const entry = priceHistory[listingId];
  if (!entry || !entry.snapshots || entry.snapshots.length < 2) {
    return 0;
  }

  let drops = 0;
  const snapshots = entry.snapshots;
  for (let i = 1; i < snapshots.length; i++) {
    if (snapshots[i].price < snapshots[i - 1].price) {
      drops++;
    }
  }
  return drops;
}

/**
 * Check if a listing was enriched within the last 24 hours.
 */
function isCachedRecently(priceHistory, listingId) {
  const entry = priceHistory[listingId];
  if (!entry || !entry.lastEnriched) return false;

  const lastDate = new Date(entry.lastEnriched + 'T00:00:00Z');
  const now = new Date();
  const diffMs = now.getTime() - lastDate.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);

  return diffHours < 24;
}

// ── ID generation ──────────────────────────────────────────────────────────

/**
 * Generate a stable ID for a listing based on its URL or key fields.
 * Uses a simple hash since we don't want a crypto import for this.
 */
function generateListingId(listing) {
  // Prefer link/listingUrl as the most stable identifier
  const url = listing.listingUrl || listing.link || '';
  if (url) {
    return simpleHash(url);
  }
  // Fall back to a composite key
  const key = [
    listing.year,
    listing.make || '',
    listing.model || '',
    listing.trim || '',
    listing.price || '',
    listing.dealer || '',
  ].join('|');
  return simpleHash(key);
}

/**
 * Simple string hash (djb2 variant). Returns a hex string.
 */
function simpleHash(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  // Convert to unsigned 32-bit hex
  return (hash >>> 0).toString(16).padStart(8, '0');
}
