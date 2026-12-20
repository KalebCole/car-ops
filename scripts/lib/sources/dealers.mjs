/**
 * Dealer website inventory search extractor (filter-driven).
 *
 * Iterates ALL non-disabled dealers from config and searches their
 * new + used inventory pages. Uses platform-specific extraction strategies.
 *
 * Supports multiple dealer website platforms:
 * - jsonld-car:     Toyota/Honda sites with schema.org Car JSON-LD
 * - jsonld-vehicle: Hyundai sites with schema.org Vehicle JSON-LD
 * - ddc-cards:      Dealer.com (DDC) platform with .vehicle-card elements
 * - text-parse:     Fallback text parsing for other dealer sites
 *
 * @param {import('playwright').Page} page
 * @param {object} filters     - Filter object from search-config.json
 * @param {object} dealerDefs  - Top-level dealers dict from search-config.json
 * @returns {Promise<Array<{title:string, year:number, trim:string, price:number|null, miles:number|null, dealer:string, source:string, link:string}>>}
 */

const DEFAULT_NEW_PATH = '/new-inventory/index.htm';
const DEFAULT_USED_PATH = '/used-inventory/index.htm';

export async function searchDealers(page, filters, dealerDefs) {
  if (!dealerDefs || Object.keys(dealerDefs).length === 0) return [];

  const { year_min, price_max } = filters;
  const currentYear = new Date().getFullYear();
  const maxYear = currentYear + 2;
  const minYear = year_min || 2020;

  const allListings = [];

  for (const [dealerId, dealer] of Object.entries(dealerDefs)) {
    if (dealer.disabled) continue;

    const urlPairs = buildUrls(dealer);

    for (const { url, isNew } of urlPairs) {
      try {
        const resp = await page.goto(url, { timeout: 30_000, waitUntil: 'domcontentloaded' });
        if (!resp || resp.status() >= 400) {
          continue; // skip 404s, 403s, etc.
        }
        await page.waitForTimeout(3000);

        let listings = [];
        switch (dealer.platform) {
          case 'jsonld-car':
            listings = await extractJsonLdCar(page, dealer, isNew);
            break;
          case 'jsonld-vehicle':
            listings = await extractJsonLdVehicle(page, dealer, isNew);
            break;
          case 'ddc-cards':
            listings = await extractDdcCards(page, dealer, isNew);
            break;
          default:
            listings = await extractTextParse(page, dealer, isNew);
        }

        allListings.push(...listings);
      } catch (err) {
        // Timeouts, navigation errors -- skip silently
        console.warn(`[Dealer] ${dealer.name}: ${err.message.split('\n')[0]}`);
      }
    }
  }

  // Filter by year range and price, then deduplicate by VDP link
  const seen = new Set();
  return allListings.filter(l => {
    if (l.year < minYear || l.year > maxYear) return false;
    if (price_max && l.price != null && l.price > price_max) return false;
    if (l.link && seen.has(l.link)) return false;
    if (l.link) seen.add(l.link);
    return true;
  });
}

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

function buildUrls(dealer) {
  const base = dealer.website.replace(/\/$/, '');
  const newPath = dealer.newPath || DEFAULT_NEW_PATH;
  const usedPath = dealer.usedPath || DEFAULT_USED_PATH;

  return [
    { url: `${base}${newPath}`, isNew: true },
    { url: `${base}${usedPath}`, isNew: false },
  ];
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizePrice(p) {
  if (p == null) return null;
  const n = typeof p === 'string' ? parseInt(p.replace(/[,$]/g, ''), 10) : p;
  return (n >= 5_000 && n <= 80_000) ? n : null;
}

// ---------------------------------------------------------------------------
// Strategy 1: JSON-LD with @type "Car" (Toyota, Honda)
// ---------------------------------------------------------------------------

async function extractJsonLdCar(page, dealer, isNew) {
  const blocks = await getJsonLdBlocks(page);
  const cars = blocks.filter(b => b['@type'] === 'Car');

  return cars.map(car => {
    const year = parseInt(car.vehicleModelDate, 10) || 0;
    const brand = car.brand || '';
    const model = car.model || '';
    const name = (car.name || '').trim();

    // Build title from JSON-LD fields
    const title = name || `${year} ${brand} ${model}`.trim();

    // Extract trim from name: "New 2026 Toyota Camry XSE" -> "XSE"
    const escapedModel = escapeRegex(model);
    const trimRegex = new RegExp(
      `^(?:New|Used|Certified)?\\s*\\d{4}\\s+${escapeRegex(brand)}\\s+${escapedModel}\\s*`,
      'i',
    );
    const trim = name.replace(trimRegex, '').trim();

    const price = sanitizePrice(car.offers?.price);
    const miles = isNew ? 0 : null;

    const vdpUrl = car.offers?.url || '';
    const link = vdpUrl.startsWith('http') ? vdpUrl : `${dealer.website}${vdpUrl}`;

    return { title, year, trim, price, miles, dealer: dealer.name, source: 'Dealer', link };
  });
}

// ---------------------------------------------------------------------------
// Strategy 2: JSON-LD with @type "Vehicle" (Hyundai)
// ---------------------------------------------------------------------------

async function extractJsonLdVehicle(page, dealer, isNew) {
  const blocks = await getJsonLdBlocks(page);
  const vehicles = blocks.filter(b => b['@type'] === 'Vehicle');

  return vehicles.map(v => {
    const year = parseInt(v.vehicleModelDate || v.releaseDate, 10) || 0;
    const brand = v.brand || v.manufacturer || '';
    const model = v.model || '';
    const name = (v.name || '').trim();
    const trim = v.vehicleConfiguration || '';

    // Build title
    const title = name || `${year} ${brand} ${model} ${trim}`.trim();

    const offer = Array.isArray(v.offers) ? v.offers[0] : v.offers;
    const price = sanitizePrice(offer?.price);

    const milesRaw = v.mileageFromOdometer?.value;
    const miles = milesRaw != null ? parseInt(milesRaw, 10) : (isNew ? 0 : null);

    const vdpUrl = v.url || offer?.url || '';
    const link = vdpUrl.startsWith('http') ? vdpUrl : `${dealer.website}${vdpUrl}`;

    return { title, year, trim, price, miles, dealer: dealer.name, source: 'Dealer', link };
  });
}

// ---------------------------------------------------------------------------
// Strategy 3: DDC / Dealer.com .vehicle-card (Ford, some Chevy, Kia)
// ---------------------------------------------------------------------------

async function extractDdcCards(page, dealer, isNew) {
  try {
    await page.waitForSelector('.vehicle-card', { timeout: 10_000 });
  } catch {
    return [];
  }

  const rawCards = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.vehicle-card')).map(card => ({
      text: card.innerText || '',
      links: Array.from(card.querySelectorAll('a[href]'))
        .map(a => a.href)
        .filter(h => /\/(new|used|commercial-new|certified|searchnew|searchused)\b/i.test(h) || /\.htm$/.test(h)),
    }));
  });

  const listings = [];

  for (const card of rawCards) {
    const lines = card.text.split('\n').map(l => l.trim()).filter(Boolean);

    // Find title line: "2024 Ford Escape ST-Line SUV I-4 cyl" or "New2027 Chevrolet Bolt LT"
    const titleLine = lines.find(l => /^(?:New|Used|Certified)?\s*\d{4}\s+\w/.test(l));
    if (!titleLine) continue;

    const yearMatch = titleLine.match(/^(?:New|Used|Certified)?\s*(\d{4})\s+(.+)/);
    if (!yearMatch) continue;

    const year = parseInt(yearMatch[1], 10);
    const rest = yearMatch[2]; // "Ford Escape ST-Line SUV I-4 cyl"
    const title = `${year} ${rest}`;

    // Extract trim: skip make + model, strip body style + engine info
    const parts = rest.split(/\s+/);
    const trimParts = parts.length > 2
      ? parts.slice(2).join(' ').replace(/\s+(?:SUV|Sedan|Truck|Van|Coupe|Hatchback|Wagon)\b.*/i, '').trim()
      : '';

    // Parse price -- prefer the final "Price\n$XX,XXX" over MSRP
    let price = null;
    const priceIdx = lines.findIndex(l => /^Price$/i.test(l));
    if (priceIdx >= 0 && priceIdx + 1 < lines.length) {
      price = sanitizePrice(lines[priceIdx + 1]);
    }
    if (!price) {
      // Fall back to MSRP
      const msrpIdx = lines.findIndex(l => /^MSRP/i.test(l));
      if (msrpIdx >= 0 && msrpIdx + 1 < lines.length) {
        price = sanitizePrice(lines[msrpIdx + 1]);
      }
    }
    if (!price) {
      // Fall back to first $ amount
      const firstPrice = card.text.match(/\$([\d,]+)/);
      price = firstPrice ? sanitizePrice(firstPrice[1]) : null;
    }

    // Parse mileage
    const milesMatch = card.text.match(/([\d,]+)\s*mi(?:les|\.)?/i);
    const miles = milesMatch
      ? parseInt(milesMatch[1].replace(/,/g, ''), 10)
      : (isNew ? 0 : null);

    const link = card.links[0] || '';

    listings.push({
      title,
      year,
      trim: trimParts,
      price,
      miles,
      dealer: dealer.name,
      source: 'Dealer',
      link,
    });
  }

  return listings;
}

// ---------------------------------------------------------------------------
// Strategy 4: Text parsing fallback
// ---------------------------------------------------------------------------

async function extractTextParse(page, dealer, isNew) {
  // Allow more time for JS-rendered content
  await page.waitForTimeout(3000);

  const bodyText = await page.evaluate(() => document.body?.innerText || '');
  const lines = bodyText.split('\n').map(l => l.trim()).filter(Boolean);

  const listings = [];
  const seenTitles = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match vehicle title: "2025 Kia Sportage Hybrid EX" or "New 2025 Kia Niro EV"
    const titleMatch = line.match(
      /(?:New|Used|Certified|CPO)?\s*(\d{4})\s+(Toyota|Honda|Hyundai|Kia|Ford|Chevrolet|Chevy|Tesla)\s+([\w\s/-]+)/i,
    );
    if (!titleMatch) continue;

    const year = parseInt(titleMatch[1], 10);
    if (year < 2018 || year > 2027) continue;

    const titleText = `${year} ${titleMatch[2]} ${titleMatch[3]}`.trim();
    const title = titleText;

    // Deduplicate within this page
    const dedup = `${year}-${titleMatch[3].trim().substring(0, 30)}`;
    if (seenTitles.has(dedup)) continue;
    seenTitles.add(dedup);

    // Extract trim from the model+rest part
    const restParts = titleMatch[3].trim().split(/\s+/);
    const trim = restParts.length > 1 ? restParts.slice(1).join(' ').trim() : '';

    // Scan nearby lines for price (within +/-5 lines)
    let price = null;
    for (let j = Math.max(0, i - 3); j < Math.min(lines.length, i + 8); j++) {
      const pm = lines[j].match(/\$([\d,]+)/);
      if (pm) {
        const p = sanitizePrice(pm[1]);
        if (p) { price = p; break; }
      }
    }

    // Only include if we found a price (reduces false positives from nav/banner text)
    if (!price) continue;

    listings.push({
      title,
      year,
      trim,
      price,
      miles: isNew ? 0 : null,
      dealer: dealer.name,
      source: 'Dealer',
      link: page.url(),
    });
  }

  return listings;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function getJsonLdBlocks(page) {
  return page.evaluate(() => {
    const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    return scripts
      .map(s => { try { return JSON.parse(s.textContent); } catch { return null; } })
      .filter(Boolean);
  });
}
