/**
 * Cars.com inventory search extractor (filter-driven).
 *
 * Builds a broad filter URL from the filters object and scrapes results.
 * Note: fuel_types[]=hybrid is known to be unreliable (returns gas vehicles),
 * but we include it for whatever server-side filtering it provides.
 * Post-scrape powertrain filtering handles the rest.
 *
 * @param {import('playwright').Page} page
 * @param {object} filters - Filter object from search-config.json
 * @returns {Promise<Array<{title: string, year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string}>>}
 */
export async function searchCarscom(page, filters) {
  try {
    const {
      body_style = [],
      drivetrain,
      price_max,
      mileage_max,
      radius_miles,
      zip,
      year_min,
    } = filters;

    // Build URL from filter params
    const params = new URLSearchParams();
    params.set('stock_type', 'used');
    params.set('zip', zip);
    params.set('maximum_distance', String(radius_miles));
    if (year_min) params.set('year_min', String(year_min));
    if (price_max) params.set('maximum_price', String(price_max));

    // Body styles: Cars.com uses lowercase with underscores
    const bodyMap = { suv: 'suv', crossover: 'crossover', sedan: 'sedan', truck: 'truck', hatchback: 'hatchback' };
    for (const style of (Array.isArray(body_style) ? body_style : [body_style])) {
      const mapped = bodyMap[style.toLowerCase()] || style.toLowerCase();
      params.append('body_styles[]', mapped);
    }

    // Drivetrain
    if (drivetrain) {
      const dtMap = { awd: 'awd', fwd: 'fwd', rwd: 'rwd', '4wd': '4wd' };
      const mapped = dtMap[drivetrain.toLowerCase()] || drivetrain.toLowerCase();
      params.append('drivetrains[]', mapped);
    }

    // Fuel types - include all electrified types
    for (const ft of ['hybrid', 'electric', 'plugin_hybrid']) {
      params.append('fuel_types[]', ft);
    }

    const url = `https://www.cars.com/shopping/results/?${params.toString()}`;

    await page.goto(url, { timeout: 30_000, waitUntil: "domcontentloaded" });

    // Wait for vehicle detail links or a no-results indicator
    try {
      await page.waitForSelector(
        'a[href*="/vehicledetail/"], [class*="no-results"], h3:has-text("No exact matches")',
        { timeout: 15_000 }
      );
    } catch {
      console.warn("[Cars.com] Timed out waiting for results to load");
      return [];
    }

    // Check for CAPTCHA or bot detection
    const pageText = await page.evaluate(() => document.body.innerText);
    if (/captcha|verify you are human|bot detection/i.test(pageText)) {
      console.warn("[Cars.com] CAPTCHA or bot detection encountered");
      return [];
    }

    // Check for no results
    if (/no exact matches found/i.test(pageText)) {
      return [];
    }

    // Extract listings -- each listing is an <li> containing an <a> with /vehicledetail/ link
    const rawListings = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll('a[href*="/vehicledetail/"]')
      );

      return links.map((a) => {
        const li = a.closest("li");
        const text = li?.innerText || a.innerText || "";
        return {
          href: a.getAttribute("href") ?? "",
          fullText: text,
        };
      });
    });

    const listings = [];

    for (const raw of rawListings) {
      const lines = raw.fullText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      // Find title line -- matches "Certified 2024 Toyota Camry SE" or "Used 2024 Toyota Camry LE"
      const titleLine = lines.find((l) =>
        /^(?:Certified|Used|New)?\s*\d{4}\s+\w/i.test(l)
      );
      if (!titleLine) continue;

      const titleMatch = titleLine.match(/(\d{4})\s+(.+)/);
      if (!titleMatch) continue;

      const year = parseInt(titleMatch[1], 10);
      const title = `${year} ${titleMatch[2]}`;

      const titleParts = titleMatch[2].split(/\s+/);
      // Trim is the parts after make+model (first 2 words)
      const trim = titleParts.length > 2 ? titleParts.slice(2).join(" ") : "";

      // Parse price: "$26,743" -- first $ amount in the text
      const priceMatch = raw.fullText.match(/\$([\d,]+)/);
      let price = priceMatch
        ? parseInt(priceMatch[1].replace(/,/g, ""), 10)
        : null;

      if (price !== null && (price < 5_000 || price > 60_000)) {
        price = null;
      }

      // Parse mileage: "40,725 mi."
      const milesMatch = raw.fullText.match(/([\d,]+)\s*mi\./);
      const miles = milesMatch
        ? parseInt(milesMatch[1].replace(/,/g, ""), 10)
        : null;

      // Find dealer name -- comes after deal rating line, before rating number
      let dealer = "";
      const dealRatingIdx = lines.findIndex((l) =>
        /^(Great|Good|Fair|High Price|No Price Analysis|Overpriced)\s*(Deal|Price)?$/i.test(l)
      );
      if (dealRatingIdx >= 0) {
        // Dealer is typically 1-2 lines after deal rating, skip badge lines
        for (let i = dealRatingIdx + 1; i < lines.length && i < dealRatingIdx + 4; i++) {
          const line = lines[i];
          if (/^\d|^Check|^Est\.|^\$|^mi\.|^American|^Award/i.test(line)) continue;
          if (line.length > 3 && line.length < 80) {
            dealer = line;
            break;
          }
        }
      }

      // Build full link
      const link = raw.href.startsWith("http")
        ? raw.href
        : `https://www.cars.com${raw.href}`;

      listings.push({
        title,
        year,
        trim,
        price,
        miles,
        dealer,
        source: "Cars.com",
        link,
      });
    }

    return listings;
  } catch (err) {
    console.warn(`[Cars.com] Error during search: ${err.message}`);
    return [];
  }
}
