/**
 * Facebook Marketplace inventory search extractor (filter-driven).
 *
 * Uses the general search endpoint (no login required).
 * Builds a broad search query from filter params.
 * Listings are capped at ~22 per query by Facebook for unauthenticated sessions.
 *
 * @param {import('playwright').Page} page
 * @param {object} filters - Filter object from search-config.json
 * @returns {Promise<Array<{title: string, year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string}>>}
 */
export async function searchFacebook(page, filters) {
  try {
    const {
      drivetrain,
      body_style = [],
      year_min,
    } = filters;

    // Build a broad search query from filters
    // e.g. "AWD hybrid SUV" or "hybrid SUV crossover"
    const queryParts = [];
    if (drivetrain) queryParts.push(drivetrain);
    queryParts.push('hybrid');
    const bodies = Array.isArray(body_style) ? body_style : [body_style];
    if (bodies.length > 0) queryParts.push(bodies[0]);

    const query = queryParts.join(' ');
    const city = 'seattle';

    const url = `https://www.facebook.com/marketplace/${city}/search?query=${encodeURIComponent(query)}&exact=false`;

    await page.goto(url, { timeout: 30_000, waitUntil: 'domcontentloaded' });

    // Dismiss login dialog if it appears
    try {
      const closeBtn = await page.waitForSelector('div[aria-label="Close"]', { timeout: 5_000 });
      if (closeBtn) await closeBtn.click();
    } catch {
      // No dialog -- that's fine
    }

    // Wait for listing links to appear
    try {
      await page.waitForSelector('a[href*="/marketplace/item/"]', { timeout: 15_000 });
    } catch {
      const text = await page.evaluate(() => document.body.innerText);
      if (/no results|no listings|0 results/i.test(text)) {
        return [];
      }
      if (/log in|sign up/i.test(text) && !text.includes('marketplace/item')) {
        console.warn('[Facebook] Login wall blocked results');
        return [];
      }
      console.warn('[Facebook] Timed out waiting for listing cards');
      return [];
    }

    // Extract listings
    const rawListings = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll('a[href*="/marketplace/item/"]')
      );
      return links.map(a => ({
        href: a.href,
        fullText: a.innerText || '',
      }));
    });

    const currentYear = new Date().getFullYear();
    const maxYear = currentYear + 1;
    const minYear = year_min || 2020;

    const listings = [];

    for (const raw of rawListings) {
      const text = raw.fullText;
      const lines = text.split('\n').filter(l => l.trim());

      // Parse price -- first $ amount is current price; second (if present) is original
      const priceMatch = text.match(/\$([\d,]+)/);
      let price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : null;
      if (price !== null && (price < 2_000 || price > 80_000)) {
        price = null; // reject outliers
      }

      // Parse title line -- "2021 Tesla model 3 Performance Sedan 4D"
      // FB format: price lines first, then title, then location, then mileage
      const titleLine = lines.find(l => /^\d{4}\s+\w/i.test(l.trim()));
      if (!titleLine) continue;

      const titleMatch = titleLine.trim().match(/^(\d{4})\s+(.+)/);
      if (!titleMatch) continue;

      const year = parseInt(titleMatch[1], 10);
      if (year < minYear || year > maxYear) continue;

      const title = titleLine.trim();
      const titleRest = titleMatch[2];

      // Extract trim -- strip known make/model words to isolate trim level
      // Since we don't have a specific query to strip, parse more generically:
      // look for make (first word), model (second word or compound), rest is trim
      let trim = titleRest;
      const words = titleRest.split(/\s+/);
      if (words.length > 2) {
        // Skip make (word 0), model (word 1), rest is trim-ish
        trim = words.slice(2).join(' ');
      } else {
        trim = '';
      }

      // Detect powertrain keywords in the original title and prepend to trim if missing.
      const ptMatch = titleRest.match(/\b(Hybrid|Plug-In Hybrid|EV|Electric)\b/i);
      if (ptMatch && !new RegExp(ptMatch[1], 'i').test(trim)) {
        trim = trim ? `${ptMatch[1]} ${trim}` : ptMatch[1];
      }

      // Parse mileage -- "48K miles", "36K miles", "180K miles"
      const milesMatch = text.match(/([\d,.]+)[Kk]\s*miles?/);
      const miles = milesMatch
        ? Math.round(parseFloat(milesMatch[1].replace(/,/g, '')) * 1_000)
        : null;

      // Parse location
      const locationLine = lines.find(l => /,\s*[A-Z]{2}\b/.test(l));
      const dealer = locationLine
        ? `FB Marketplace \u00b7 ${locationLine.trim()}`
        : 'FB Marketplace';

      // Build link (strip tracking params)
      const itemMatch = raw.href.match(/\/marketplace\/item\/(\d+)/);
      const link = itemMatch
        ? `https://www.facebook.com/marketplace/item/${itemMatch[1]}/`
        : raw.href;

      listings.push({
        title,
        year,
        trim,
        price,
        miles,
        dealer,
        source: 'Facebook',
        link,
      });
    }

    return listings;
  } catch (err) {
    console.warn(`[Facebook] Error during search: ${err.message}`);
    return [];
  }
}
