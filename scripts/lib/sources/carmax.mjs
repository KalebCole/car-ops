/**
 * CarMax inventory search extractor.
 *
 * @param {import('playwright').Page} page
 * @param {object} filterInput - Filter object, or legacy candidate config
 * @param {object} [locationConfig] - Legacy location config for old call signature
 * @returns {Promise<Array<{year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string}>>}
 */
export async function searchCarmax(page, filterInput, locationConfig) {
  try {
    const {
      path,
      minYear,
      maxYear,
      radiusMiles,
      zip,
      maxPrice,
      maxMileage,
      drivetrain,
    } = normalizeFilters(filterInput, locationConfig);

    const params = new URLSearchParams();
    params.set('year', `${minYear}-${maxYear}`);
    params.set('radius', String(radiusMiles));
    if (zip) params.set('zip', zip);
    if (maxPrice) params.set('price', `0-${maxPrice}`);
    if (maxMileage) params.set('mileage', `0-${maxMileage}`);
    if (drivetrain) params.set('drivetrain', drivetrain.toLowerCase());

    const url = `https://www.carmax.com/cars${path}?${params.toString()}`;

    await page.goto(url, { timeout: 30_000, waitUntil: "domcontentloaded" });

    // CarMax uses MUI card tiles - wait for them to render
    try {
      await page.waitForSelector(
        '.kmx-car-tile__content, [class*="kmx-car-tile"]',
        { timeout: 15_000 }
      );
    } catch {
      const text = await page.evaluate(() => document.body.innerText);
      if (/no results|no cars found|0 matches/i.test(text)) {
        return [];
      }
      if (/captcha|verify you are human|bot detection/i.test(text)) {
        console.warn("[CarMax] CAPTCHA or bot detection encountered");
        return [];
      }
      console.warn("[CarMax] Timed out waiting for listing cards");
      return [];
    }

    // Extract listings from .kmx-car-tile__content cards
    const rawListings = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll(".kmx-car-tile__content")
      );

      return cards.map((card) => {
        const h3 = card.querySelector("h3");
        const linkEl = card.querySelector('a[href*="/car/"]');
        const innerText = card.innerText || "";

        return {
          title: h3?.textContent?.trim() ?? "",
          href: linkEl?.getAttribute("href") ?? "",
          fullText: innerText,
        };
      });
    });

    const listings = [];

    for (const raw of rawListings) {
      // Parse year and trim from title like "2023 Chevrolet Bolt EUV Premier"
      const titleMatch = raw.title.match(/^(\d{4})\s+(.+)/);
      if (!titleMatch) continue;

      const year = parseInt(titleMatch[1], 10);
      const titleParts = titleMatch[2].split(/\s+/);
      const trim = titleParts.length > 2 ? titleParts.slice(2).join(" ") : "";

      // Parse price from innerText: "$18,998*" or "$23,998*"
      const priceMatch = raw.fullText.match(/\$([\d,]+)\*/);
      let price = priceMatch
        ? parseInt(priceMatch[1].replace(/,/g, ""), 10)
        : null;

      if (price !== null && (price < 5_000 || price > 60_000)) {
        price = null;
      }

      // Parse mileage from innerText: "43K mi" or "15K mi"
      const milesMatch = raw.fullText.match(/([\d,]+)K\s*mi/i);
      const miles = milesMatch
        ? parseInt(milesMatch[1].replace(/,/g, ""), 10) * 1_000
        : null;

      // Build full link
      const link = raw.href.startsWith("http")
        ? raw.href
        : raw.href
          ? `https://www.carmax.com${raw.href}`
          : "";

      // Extract store from innerText: "CarMax Renton, WA"
      const storeMatch = raw.fullText.match(/CarMax\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?,\s*[A-Z]{2}/);
      const dealer = storeMatch ? storeMatch[0] : "CarMax";

      listings.push({
        year,
        trim,
        price,
        miles,
        dealer,
        source: "CarMax",
        link,
      });
    }

    return listings;
  } catch (err) {
    console.warn(`[CarMax] Error during search: ${err.message}`);
    return [];
  }
}

function normalizeFilters(filterInput, locationConfig) {
  if (filterInput?.carmax && Array.isArray(filterInput?.years)) {
    const path = filterInput.carmax.path || '';
    const minYear = Math.min(...filterInput.years);
    const maxYear = Math.max(...filterInput.years);
    const radiusMiles = locationConfig?.radiusMiles || 100;
    const zip = locationConfig?.zip || '98101';
    return {
      path,
      minYear,
      maxYear,
      radiusMiles,
      zip,
      maxPrice: null,
      maxMileage: null,
      drivetrain: null,
    };
  }

  const filters = filterInput || {};
  const body = Array.isArray(filters.body_style)
    ? filters.body_style[0]
    : filters.body_style;
  const suffix = body ? `/${String(body).toLowerCase()}` : '';

  const minYear = Number(filters.year_min) || 2020;
  const maxYear = new Date().getFullYear() + 1;

  return {
    path: suffix,
    minYear,
    maxYear,
    radiusMiles: Number(filters.radius_miles) || 100,
    zip: filters.zip || '98101',
    maxPrice: Number(filters.price_max) || null,
    maxMileage: Number(filters.mileage_max) || null,
    drivetrain: filters.drivetrain || null,
  };
}
