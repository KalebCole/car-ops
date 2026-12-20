/**
 * Cars.com price history extractor.
 *
 * Fetches the price history for a listing by visiting its VDP (vehicle detail page)
 * and expanding the "Price history" section.
 *
 * @param {import('playwright').Page} page
 * @param {string} vdpUrl - Full URL to the Cars.com vehicle detail page
 * @returns {Promise<{listedDate: string|null, daysOnLot: number|null, priceDropTotal: number|null, priceHistory: Array<{date: string, change: string, price: number}>}>}
 */
export async function getPriceHistory(page, vdpUrl) {
  const result = {
    listedDate: null,
    daysOnLot: null,
    priceDropTotal: null,
    priceHistory: [],
  };

  try {
    await page.goto(vdpUrl, { timeout: 30_000, waitUntil: 'domcontentloaded' });

    // Wait for the price history button to appear
    const priceHistoryButton = await page.waitForSelector(
      'button:has-text("Price history")',
      { timeout: 10_000 }
    ).catch(() => null);

    if (!priceHistoryButton) {
      // No price history available for this listing
      return result;
    }

    // Check if already expanded
    const isExpanded = await priceHistoryButton.getAttribute('aria-expanded');
    if (isExpanded !== 'true') {
      await priceHistoryButton.click();
      // Wait for the table to appear
      await page.waitForSelector('table', { timeout: 5_000 }).catch(() => null);
    }

    // Extract price history from the table
    const historyData = await page.evaluate(() => {
      // Find the price history region/table
      const tables = Array.from(document.querySelectorAll('table'));
      
      for (const table of tables) {
        const rows = Array.from(table.querySelectorAll('tbody tr'));
        if (rows.length === 0) continue;

        // Check if this looks like a price history table (has Date, Change, Price columns)
        const headerRow = table.querySelector('thead tr');
        const headers = headerRow 
          ? Array.from(headerRow.querySelectorAll('th')).map(th => th.textContent?.trim().toLowerCase())
          : [];
        
        if (!headers.includes('date') || !headers.includes('price')) continue;

        const history = [];
        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll('td'));
          if (cells.length < 3) continue;

          const dateText = cells[0]?.textContent?.trim() || '';
          const changeText = cells[1]?.textContent?.trim() || '';
          const priceText = cells[2]?.textContent?.trim() || '';

          // Parse price (remove $ and commas)
          const priceMatch = priceText.match(/\$([\d,]+)/);
          const price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : null;

          if (dateText && price !== null) {
            history.push({
              date: dateText,
              change: changeText,
              price,
            });
          }
        }

        if (history.length > 0) {
          return history;
        }
      }

      return [];
    });

    result.priceHistory = historyData;

    if (historyData.length > 0) {
      // Find the "Listed" entry to get the original listing date
      const listedEntry = historyData.find(h => /listed/i.test(h.change));
      if (listedEntry) {
        result.listedDate = listedEntry.date;
        
        // Calculate days on lot
        const dateMatch = listedEntry.date.match(/(\d{2})\/(\d{2})\/(\d{2})/);
        if (dateMatch) {
          const [, month, day, year] = dateMatch;
          const listedDate = new Date(`20${year}-${month}-${day}`);
          const now = new Date();
          const diffMs = now.getTime() - listedDate.getTime();
          result.daysOnLot = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        }
      }

      // Calculate total price drop
      const prices = historyData.map(h => h.price).filter(p => p !== null);
      if (prices.length >= 2) {
        const originalPrice = prices[prices.length - 1]; // Listed price is last (oldest)
        const currentPrice = prices[0]; // Current price is first (newest)
        result.priceDropTotal = originalPrice - currentPrice;
      }
    }

    return result;
  } catch (err) {
    console.warn(`[Cars.com] Error fetching price history for ${vdpUrl}: ${err.message}`);
    return result;
  }
}

/**
 * Enrich an array of listings with price history data.
 * Only fetches for Cars.com listings.
 *
 * @param {import('playwright').BrowserContext} context - Playwright browser context
 * @param {Array<{source: string, link: string, [key: string]: any}>} listings
 * @param {object} options
 * @param {number} [options.maxListings=10] - Max number of listings to fetch price history for
 * @param {boolean} [options.verbose=false] - Log progress
 * @returns {Promise<Array<{...listing, priceHistory?: object}>>}
 */
export async function enrichWithPriceHistory(context, listings, options = {}) {
  const { maxListings = 10, verbose = false } = options;

  // Filter to Cars.com listings only
  const carscomListings = listings.filter(l => 
    l.source === 'Cars.com' && l.link?.includes('cars.com')
  );

  const toFetch = carscomListings.slice(0, maxListings);
  
  if (verbose && toFetch.length > 0) {
    console.log(`  Fetching price history for ${toFetch.length} Cars.com listings...`);
  }

  for (const listing of toFetch) {
    const page = await context.newPage();
    try {
      const history = await getPriceHistory(page, listing.link);
      listing.listedDate = history.listedDate;
      listing.daysOnLot = history.daysOnLot;
      listing.priceDropTotal = history.priceDropTotal;
      listing.priceHistory = history.priceHistory;
      
      if (verbose && history.daysOnLot !== null) {
        console.log(`    ${listing.title || listing.trim}: ${history.daysOnLot} days, -$${history.priceDropTotal || 0}`);
      }
    } catch (err) {
      console.warn(`    Error: ${err.message}`);
    } finally {
      await page.close();
    }
  }

  return listings;
}
