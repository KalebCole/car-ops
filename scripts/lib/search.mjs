/**
 * search.mjs - Filter-driven search orchestrator.
 *
 * Takes a filters object and orchestrates searching across all sources
 * (Cars.com, CarMax, Carvana, dealer websites, Facebook Marketplace).
 * Returns a unified, deduplicated, sorted array of listing objects.
 *
 * @module search
 */

import { createHash } from 'node:crypto';
import { getDealers, getEnabledSources } from './config.mjs';
import { searchCarscom } from './sources/carscom.mjs';
import { searchCarmax } from './sources/carmax.mjs';
import { searchCarvana } from './sources/carvana.mjs';
import { searchDealers } from './sources/dealers.mjs';
import { searchFacebook } from './sources/facebook.mjs';

// ── Known makes for title parsing ───────────────────────────────────────────

const KNOWN_MAKES = [
  'Toyota', 'Honda', 'Hyundai', 'Kia', 'Ford', 'Chevrolet', 'Chevy',
  'Tesla', 'Nissan', 'Subaru', 'Mazda', 'Volkswagen', 'BMW', 'Mercedes-Benz',
  'Lexus', 'Acura', 'Jeep', 'Dodge', 'Chrysler', 'GMC', 'Buick', 'Cadillac',
  'Lincoln', 'Volvo', 'Audi', 'Mitsubishi', 'Genesis', 'Rivian', 'Lucid',
  'Polestar', 'Mini', 'Porsche',
];

// Map normalized variants to canonical make name
const MAKE_ALIASES = {
  chevy: 'Chevrolet',
};

// Known compound model names (model includes multiple words or hyphens)
// Key is lowercase, value is canonical form
const COMPOUND_MODELS = {
  'rav4 hybrid': 'RAV4 Hybrid',
  'rav4 prime': 'RAV4 Prime',
  'cr-v': 'CR-V',
  'cr-v hybrid': 'CR-V Hybrid',
  'hr-v': 'HR-V',
  'model 3': 'Model 3',
  'model y': 'Model Y',
  'model s': 'Model S',
  'model x': 'Model X',
  'bolt euv': 'Bolt EUV',
  'bolt ev': 'Bolt EV',
  'niro ev': 'Niro EV',
  'niro phev': 'Niro PHEV',
  'ioniq 5': 'Ioniq 5',
  'ioniq 6': 'Ioniq 6',
  'santa fe': 'Santa Fe',
  'santa fe hybrid': 'Santa Fe Hybrid',
  'escape hybrid': 'Escape Hybrid',
  'camry hybrid': 'Camry Hybrid',
  'accord hybrid': 'Accord Hybrid',
  'sonata hybrid': 'Sonata Hybrid',
  'tucson hybrid': 'Tucson Hybrid',
  'tucson plug-in hybrid': 'Tucson Plug-In Hybrid',
  'sportage hybrid': 'Sportage Hybrid',
  'sportage plug-in hybrid': 'Sportage Plug-In Hybrid',
  'grand cherokee': 'Grand Cherokee',
  'f-150': 'F-150',
};

// Powertrain keywords that indicate a hybrid/EV/PHEV listing
const POWERTRAIN_KEYWORDS = /\b(hybrid|plug-in|phev|ev|electric|prime|bolt|ioniq|niro\s+ev|model\s+[3ysx])\b/i;

// Known brand names to extract from dealer names
const DEALER_BRANDS = [
  'Toyota', 'Honda', 'Hyundai', 'Kia', 'Ford', 'Chevrolet', 'Chevy',
  'Tesla', 'Nissan', 'Subaru', 'Mazda', 'Volkswagen', 'BMW', 'Mercedes',
  'Lexus', 'Acura', 'Jeep', 'Dodge', 'Chrysler', 'GMC', 'Buick', 'Cadillac',
  'Lincoln', 'Volvo', 'Audi', 'Mitsubishi', 'Genesis',
];

// ── Source registry ─────────────────────────────────────────────────────────

const SOURCES = {
  'cars.com':  { label: 'Cars.com',  fn: searchCarscom },
  carmax:      { label: 'CarMax',    fn: searchCarmax },
  carvana:     { label: 'Carvana',   fn: searchCarvana },
  dealers:     { label: 'Dealers',   fn: null },  // special handling
  facebook:    { label: 'Facebook',  fn: searchFacebook },
};

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Run search across all (or a filtered subset of) sources.
 *
 * @param {import('playwright').Browser} browser - Playwright browser instance
 * @param {object} filters - Filter object from config (see search-config.json .filters)
 * @param {object} [options]
 * @param {string} [options.source] - Only search this source key
 * @param {boolean} [options.dryRun] - Log URLs without navigating
 * @param {boolean} [options.verbose] - Verbose logging
 * @param {function} [options.log] - Log function (defaults to stderr)
 * @param {function} [options.vlog] - Verbose log function
 * @returns {Promise<Array<object>>} Unified listing array
 */
export async function runSearch(browser, filters, options = {}) {
  const {
    source: sourceFilter,
    dryRun = false,
    log = (msg) => process.stderr.write(msg + '\n'),
    vlog = () => {},
  } = options;

  const dealerDefs = getDealers();

  // Determine which sources to search
  let sourceKeys = getEnabledSources().filter((key) => SOURCES[key]);
  if (sourceFilter) {
    const normalized = sourceFilter.toLowerCase().replace(/\s+/g, '');
    // Allow aliases: "carscom" → "cars.com", "fb" → "facebook"
    const aliasMap = {
      carscom: 'cars.com',
      'cars.com': 'cars.com',
      carmax: 'carmax',
      carvana: 'carvana',
      dealers: 'dealers',
      dealer: 'dealers',
      facebook: 'facebook',
      fb: 'facebook',
    };
    const mapped = aliasMap[normalized];
    if (!mapped || !SOURCES[mapped]) {
      log(`Unknown source: ${sourceFilter}. Valid: ${Object.keys(SOURCES).join(', ')}`);
      return [];
    }
    sourceKeys = [mapped];
  }

  if (dryRun) {
    log('=== DRY RUN - would search these sources ===');
    for (const key of sourceKeys) {
      log(`  ${SOURCES[key].label} (${key})`);
    }
    log(`  Filters: ${JSON.stringify(filters, null, 2)}`);
    return [];
  }

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
  });
  // Hide webdriver property
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  let allListings = [];

  for (const key of sourceKeys) {
    const src = SOURCES[key];
    log(`Searching ${src.label}...`);

    const page = await context.newPage();
    try {
      let raw;
      if (key === 'dealers') {
        raw = await searchDealers(page, filters, dealerDefs);
      } else {
        raw = await src.fn(page, filters);
      }
      vlog(`  ${src.label}: ${raw.length} raw listings`);
      allListings.push(...raw.map(l => ({ ...l, _sourceKey: key })));
    } catch (err) {
      log(`  ${src.label}: ERROR - ${err.message}`);
    } finally {
      await page.close();
    }
  }

  await context.close();

  // Post-scrape filtering
  log(`Raw total: ${allListings.length} listings`);
  allListings = applyPostFilters(allListings, filters, { log, vlog });
  log(`After filtering: ${allListings.length} listings`);

  // Enrich each listing with parsed make/model/trim/etc.
  const enriched = allListings.map(l => enrichListing(l));

  // Deduplicate by listingUrl
  const seen = new Set();
  const deduped = enriched.filter(l => {
    if (!l.listingUrl || seen.has(l.listingUrl)) return false;
    seen.add(l.listingUrl);
    return true;
  });
  vlog(`After dedup: ${deduped.length} listings`);

  // Sort by price ascending (null at end)
  deduped.sort((a, b) => {
    if (a.price == null && b.price == null) return 0;
    if (a.price == null) return 1;
    if (b.price == null) return -1;
    return a.price - b.price;
  });

  log(`Final: ${deduped.length} listings`);
  return deduped;
}

// ── Post-scrape filtering ───────────────────────────────────────────────────

function applyPostFilters(listings, filters, { log, vlog }) {
  const { price_max, mileage_max, mileage_max_toyota, year_min } = filters;
  const currentYear = new Date().getFullYear();
  const maxYear = currentYear + 2; // allow next year's models

  let result = listings;

  // Filter by year_min
  if (year_min) {
    const before = result.length;
    result = result.filter(l => {
      if (!l.year) return true; // keep if unknown
      return l.year >= year_min && l.year <= maxYear;
    });
    const dropped = before - result.length;
    if (dropped > 0) vlog(`  Dropped ${dropped} listings outside year range ${year_min}-${maxYear}`);
  }

  // Filter by price_max
  if (price_max) {
    const before = result.length;
    result = result.filter(l => {
      if (l.price == null) return true; // keep if unknown
      return l.price <= price_max;
    });
    const dropped = before - result.length;
    if (dropped > 0) vlog(`  Dropped ${dropped} listings above price $${price_max}`);
  }

  // Filter by mileage_max (with Toyota exception)
  if (mileage_max) {
    const before = result.length;
    result = result.filter(l => {
      if (l.miles == null) return true; // keep if unknown
      // Determine if this is a Toyota by checking the title
      const title = (l.title || l.trim || '').toLowerCase();
      const isToyota = /\btoyota\b/.test(title);
      const maxMiles = (isToyota && mileage_max_toyota) ? mileage_max_toyota : mileage_max;
      return l.miles <= maxMiles;
    });
    const dropped = before - result.length;
    if (dropped > 0) vlog(`  Dropped ${dropped} listings above mileage limits`);
  }

  // Powertrain filter: keep only hybrid/EV/PHEV listings
  {
    const before = result.length;
    result = result.filter(l => {
      // Combine all text fields that might indicate powertrain
      const text = [l.title, l.trim, l.model].filter(Boolean).join(' ');
      return POWERTRAIN_KEYWORDS.test(text);
    });
    const dropped = before - result.length;
    if (dropped > 0) vlog(`  Dropped ${dropped} non-hybrid/EV listings by powertrain filter`);
  }

  return result;
}

// ── Listing enrichment ──────────────────────────────────────────────────────

/**
 * Generate a deterministic listing ID from source + URL.
 */
function makeListingId(source, url) {
  const hash = createHash('sha256').update(`${source}|${url}`).digest('hex');
  return hash.substring(0, 16);
}

/**
 * Parse make from a title string.
 * Returns { make, afterMakeIndex } or null.
 */
function parseMake(titleWords) {
  // Try two-word makes first (Mercedes-Benz)
  if (titleWords.length >= 2) {
    const twoWord = `${titleWords[0]} ${titleWords[1]}`;
    const found = KNOWN_MAKES.find(m => m.toLowerCase() === twoWord.toLowerCase());
    if (found) return { make: found, consumed: 2 };
  }
  // Single-word makes
  if (titleWords.length >= 1) {
    const oneWord = titleWords[0];
    const lower = oneWord.toLowerCase();
    // Check aliases
    if (MAKE_ALIASES[lower]) return { make: MAKE_ALIASES[lower], consumed: 1 };
    // Check known makes
    const found = KNOWN_MAKES.find(m => m.toLowerCase() === lower);
    if (found) return { make: found, consumed: 1 };
  }
  return null;
}

/**
 * Parse model from remaining title words after make.
 * Tries compound models first, then falls back to single word.
 */
function parseModel(words) {
  // Try longest compound models first (up to 3 words)
  for (let len = Math.min(3, words.length); len >= 1; len--) {
    const candidate = words.slice(0, len).join(' ');
    const lower = candidate.toLowerCase();
    if (COMPOUND_MODELS[lower]) {
      return { model: COMPOUND_MODELS[lower], consumed: len };
    }
  }
  // Fall back to first word as model
  if (words.length >= 1) {
    return { model: words[0], consumed: 1 };
  }
  return { model: '', consumed: 0 };
}

/**
 * Parse a full title like "2023 Toyota RAV4 Hybrid XLE" into components.
 */
function parseTitle(title) {
  if (!title) return { year: null, make: null, model: null, trim: '' };

  // Strip leading condition prefix
  const cleaned = title.replace(/^(?:Certified|Used|New|CPO)\s*/i, '').trim();
  const yearMatch = cleaned.match(/^(\d{4})\s+(.+)/);
  if (!yearMatch) return { year: null, make: null, model: null, trim: title };

  const year = parseInt(yearMatch[1], 10);
  const rest = yearMatch[2];
  const words = rest.split(/\s+/);

  const makeResult = parseMake(words);
  if (!makeResult) {
    return { year, make: null, model: null, trim: rest };
  }

  const afterMake = words.slice(makeResult.consumed);
  const modelResult = parseModel(afterMake);
  const afterModel = afterMake.slice(modelResult.consumed);
  const trim = afterModel.join(' ').trim();

  return {
    year,
    make: makeResult.make,
    model: modelResult.model,
    trim,
  };
}

/**
 * Infer dealer brand from dealer name.
 * "Toyota of Seattle" -> "Toyota", "CarMax Renton, WA" -> null
 */
function inferDealerBrand(dealerName) {
  if (!dealerName) return null;
  const lower = dealerName.toLowerCase();
  for (const brand of DEALER_BRANDS) {
    if (lower.includes(brand.toLowerCase())) return brand;
  }
  return null;
}

/**
 * Enrich a raw listing from a scraper into the full output schema.
 */
function enrichListing(raw) {
  // Build the title from raw fields if not provided directly
  const title = raw.title || '';
  const parsed = parseTitle(title);

  // Clean up listingUrl
  const listingUrl = raw.link || raw.listingUrl || '';

  // Determine source label
  const sourceMap = {
    'Cars.com': 'cars.com',
    CarMax: 'carmax',
    Carvana: 'carvana',
    Dealer: 'dealer',
    Facebook: 'facebook',
  };
  const source = sourceMap[raw.source] || raw.source || '';

  return {
    id: makeListingId(source, listingUrl),
    source,
    title,
    year: parsed.year ?? raw.year ?? null,
    make: parsed.make,
    model: parsed.model,
    trim: parsed.trim || raw.trim || '',
    price: raw.price ?? null,
    mileage: raw.miles ?? raw.mileage ?? null,
    drivetrain: null,      // not reliably available from scrapers
    bodyStyle: null,        // not reliably available from scrapers
    dealer: raw.dealer || null,
    dealerBrand: inferDealerBrand(raw.dealer),
    listingUrl,
    imageUrl: raw.imageUrl || null,
  };
}
