/**
 * Carvana inventory search extractor (filter-driven).
 *
 * Builds a broad filter URL from the filters object and scrapes results.
 * Carvana uses path-based + query-param filtering.
 *
 * @param {import('playwright').Page} page
 * @param {object} filters - Filter object from search-config.json
 * @returns {Promise<Array<{title: string, year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string}>>}
 */
export async function searchCarvana(page, filters) {
  try {
    const {
      body_style = [],
      drivetrain,
      price_max,
      mileage_max,
      zip,
      year_min,
    } = filters;

    const currentYear = new Date().getFullYear();
    const maxYear = currentYear + 1;
    const minYear = year_min || 2020;

    // Build Carvana filter URL
    // Carvana uses path segments for body style and query params for other filters
    // drivetrainId: 1=AWD/4WD, 2=FWD, 3=RWD
    // fuelTypeId: 2=Hybrid, 3=Electric, 4=Plug-In Hybrid
    const params = new URLSearchParams();
    if (zip) params.set('zip', zip);
    if (price_max) params.set('maxPrice', String(price_max));
    if (mileage_max) params.set('maxMileage', String(mileage_max));
    params.set('year', `${minYear}-${maxYear}`);

    // Drivetrain
    if (drivetrain) {
      const dtMap = { awd: '1', '4wd': '1', fwd: '2', rwd: '3' };
      const id = dtMap[drivetrain.toLowerCase()];
      if (id) params.set('drivetrainId', id);
    }

    // Fuel types - all electrified
    params.set('fuelTypeId', '2,3,4');

    // Body style path - use the first body style for path segment, rest as params
    // Carvana body paths: /cars/suv, /cars/crossover, /cars/sedan, etc.
    const bodyStyles = Array.isArray(body_style) ? body_style : [body_style];
    const primaryBody = bodyStyles[0]?.toLowerCase() || 'suv';

    const url = `https://www.carvana.com/cars/${primaryBody}?${params.toString()}`;

    await page.goto(url, { timeout: 30_000, waitUntil: "domcontentloaded" });

    // Wait for vehicle listing links to appear
    try {
      await page.waitForSelector(
        'a[href*="/vehicle/"]',
        { timeout: 15_000 }
      );
    } catch {
      const text = await page.evaluate(() => document.body.innerText);
      if (/no results|no vehicles|0 results|0 cars/i.test(text)) {
        return [];
      }
      if (/captcha|verify you are human|bot detection/i.test(text)) {
        console.warn("[Carvana] CAPTCHA or bot detection encountered");
        return [];
      }
      console.warn("[Carvana] Timed out waiting for listing cards");
      return [];
    }

    // Extract listings from vehicle links
    const rawListings = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll('a[href*="/vehicle/"]')
      );

      return links
        .filter((a) => a.getAttribute("href")?.includes("refSource"))
        .map((a) => {
          const href = a.getAttribute("href") ?? "";
          const innerText = a.innerText || "";
          return { href, fullText: innerText };
        });
    });

    const listings = [];

    for (const raw of rawListings) {
      const lines = raw.fullText.split("\n").filter((l) => l.trim());

      // Find the title line -- matches "2023 Chevrolet Bolt EUV" pattern
      const titleLine = lines.find((l) => /^\d{4}\s+\w/.test(l.trim()));
      if (!titleLine) continue;

      const titleMatch = titleLine.trim().match(/^(\d{4})\s+(.+)/);
      if (!titleMatch) continue;

      const year = parseInt(titleMatch[1], 10);
      const title = titleLine.trim();

      // Extract trim -- it's typically the line after the title
      const titleIdx = lines.indexOf(titleLine);
      const trimLine = lines[titleIdx + 1] || "";
      let trim = /^[A-Z0-9]/.test(trimLine.trim()) &&
        !/^\d+k?\s*mi/i.test(trimLine.trim()) &&
        !/^\$/.test(trimLine.trim())
        ? trimLine.trim()
        : "";

      // Detect powertrain keywords in the title and prepend to trim if missing.
      // Carvana puts "Hybrid", "Plug-In Hybrid", "EV" in the title line, not the trim line.
      const titleRest = titleMatch[2]; // e.g. "Toyota Camry Hybrid"
      const ptMatch = titleRest.match(/\b(Hybrid|Plug-In Hybrid|EV|Electric)\b/i);
      if (ptMatch && !new RegExp(ptMatch[1], 'i').test(trim)) {
        trim = trim ? `${ptMatch[1]} ${trim}` : ptMatch[1];
      }

      // Parse price: "$23,990"
      const priceMatch = raw.fullText.match(/\$([\d,]+)/);
      let price = priceMatch
        ? parseInt(priceMatch[1].replace(/,/g, ""), 10)
        : null;

      if (price !== null && (price < 5_000 || price > 60_000)) {
        price = null;
      }

      // Parse mileage: "19k miles" or "31k miles"
      const milesMatch = raw.fullText.match(/([\d,]+)k\s*miles?/i);
      const miles = milesMatch
        ? parseInt(milesMatch[1].replace(/,/g, ""), 10) * 1_000
        : null;

      // Build full link
      const link = raw.href.startsWith("http")
        ? raw.href
        : raw.href
          ? `https://www.carvana.com${raw.href}`
          : "";

      listings.push({
        title,
        year,
        trim,
        price,
        miles,
        dealer: "Carvana",
        source: "Carvana",
        link,
      });
    }

    return listings;
  } catch (err) {
    console.warn(`[Carvana] Error during search: ${err.message}`);
    return [];
  }
}
