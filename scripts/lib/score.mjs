/**
 * score.mjs - Deal-quality scoring for enriched car listings.
 *
 * Pure computation module: no I/O, no browser, no network.
 * Deterministic: same input always produces same output.
 */

const TARGET_PRICE = 25000;

// ── Individual scoring functions (0–10 scale) ───────────────────────────────

/**
 * Score based on days the listing has been on the lot.
 * Longer = more motivated seller.
 * Null → 2 (conservative: can't confirm it's been sitting).
 */
export function scoreDaysOnLot(days) {
  if (days == null) return 2;
  if (days >= 90) return 10;
  if (days >= 60) return 8;
  if (days >= 30) return 5;
  return 2;
}

/**
 * Score based on whether the listing is at a wrong-brand dealer
 * (e.g., a Toyota at a Honda dealership). Wrong-brand dealers
 * are more motivated to move non-franchise inventory.
 * Null → 0 (conservative).
 */
export function scoreWrongBrand(isWrong) {
  return isWrong ? 10 : 0;
}

/**
 * Score based on number of price drops.
 * More drops = more motivated seller.
 * Null → 2 (conservative).
 */
export function scorePriceDrops(count) {
  if (count == null) return 2;
  if (count >= 2) return 10;
  if (count >= 1) return 6;
  return 2;
}

/**
 * Score based on listing price vs. $25K target.
 * Closer to or below target = better deal opportunity.
 * Null → 0 (conservative: can't evaluate without price).
 */
export function scorePriceVsTarget(price) {
  if (price == null) return 0;
  if (price <= TARGET_PRICE) return 10;
  if (price <= 29000) return 6;
  if (price <= 32000) return 3;
  return 0;
}

/**
 * Score based on make reliability reputation.
 * Null → 3 (conservative).
 */
export function scoreReliability(make) {
  if (make == null) return 3;
  const normalized = make.toLowerCase().trim();
  if (normalized === 'toyota') return 10;
  if (normalized === 'honda') return 8;
  if (normalized === 'hyundai' || normalized === 'kia') return 5;
  return 3;
}

/**
 * Score based on mileage. Lower = better.
 * Null → 4 (conservative midpoint).
 */
export function scoreMileage(miles) {
  if (miles == null) return 4;
  if (miles < 20000) return 10;
  if (miles <= 35000) return 7;
  if (miles <= 50000) return 4;
  return 2;
}

// ── Composite scoring ───────────────────────────────────────────────────────

const WEIGHTS = {
  daysOnLot:     0.30,
  wrongBrand:    0.25,
  priceDrops:    0.15,
  priceVsTarget: 0.15,
  reliability:   0.10,
  mileage:       0.05,
};

/**
 * Compute a weighted deal score (0–10) from a score breakdown object.
 * Returns a number rounded to one decimal place.
 */
export function computeDealScore(breakdown) {
  const raw =
    breakdown.daysOnLot     * WEIGHTS.daysOnLot +
    breakdown.wrongBrand    * WEIGHTS.wrongBrand +
    breakdown.priceDrops    * WEIGHTS.priceDrops +
    breakdown.priceVsTarget * WEIGHTS.priceVsTarget +
    breakdown.reliability   * WEIGHTS.reliability +
    breakdown.mileage       * WEIGHTS.mileage;

  return Math.round(raw * 10) / 10;
}

/**
 * Map a deal score (0–10) to a letter grade.
 */
export function computeGrade(score) {
  if (score >= 8) return 'A';
  if (score >= 6) return 'B';
  if (score >= 4) return 'C';
  return 'D';
}

/**
 * Compute a lowball offer target based on listing price and deal grade.
 * Returns null if price is null.
 */
export function computeLowballTarget(price, grade) {
  if (price == null) return null;

  const discounts = { A: 0.225, B: 0.175, C: 0.125, D: 0.075 };
  const rate = discounts[grade] ?? 0.075;
  return Math.round(price * (1 - rate));
}

// ── Main entry point ────────────────────────────────────────────────────────

/**
 * Score an array of enriched listings. Returns a NEW array (does not mutate
 * input) with scoring fields added, sorted by dealScore descending.
 *
 * Added fields: dealScore, dealGrade, lowballTarget, scoreBreakdown
 */
export function scoreListings(listings) {
  const scored = listings.map(listing => {
    const breakdown = {
      daysOnLot:     scoreDaysOnLot(listing.daysOnLot),
      wrongBrand:    scoreWrongBrand(listing.wrongBrand),
      priceDrops:    scorePriceDrops(listing.priceDropCount),
      priceVsTarget: scorePriceVsTarget(listing.price),
      reliability:   scoreReliability(listing.make),
      mileage:       scoreMileage(listing.miles ?? listing.mileage),
    };

    const dealScore = computeDealScore(breakdown);
    const dealGrade = computeGrade(dealScore);
    const lowballTarget = computeLowballTarget(listing.price, dealGrade);

    return {
      ...listing,
      dealScore,
      dealGrade,
      lowballTarget,
      scoreBreakdown: breakdown,
    };
  });

  // Sort by dealScore descending (best deals first)
  scored.sort((a, b) => b.dealScore - a.dealScore);

  return scored;
}
