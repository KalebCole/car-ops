import { normalizeQuote } from '../../quote-schema.mjs';
import { loadSelectors, safeClick, safeFill, safeReadText, safeSelect } from './browser.mjs';

const QUOTE_URL = 'https://www.progressive.com/auto/';

function buildRawQuoteResult({ vin, profile, annualPremium }) {
  const sixMonthPremium = annualPremium / 2;
  return {
    vin,
    carrier: 'progressive',
    sourceType: 'direct',
    sixMonthPremium,
    annualPremium,
    coverageTier: 'standard',
    bundledWithRentersOrHome: Boolean(profile?.coverage?.rentersBundle),
    quotedAt: new Date().toISOString(),
    notes: 'Automated Progressive quote flow result.'
  };
}

function getSelectorConfig(selectors, path) {
  const parts = path.split('.');
  let node = selectors;
  for (const part of parts) {
    node = node?.[part];
  }
  return node ?? null;
}

function pickPrimarySelector(selectors, candidatePaths) {
  for (const candidatePath of candidatePaths) {
    const node = getSelectorConfig(selectors, candidatePath);
    if (node?.primary) {
      return {
        primary: node.primary,
        fallbacks: Array.isArray(node.fallbacks) ? node.fallbacks : []
      };
    }
  }
  return null;
}

function parsePremiumFromText(text) {
  if (!text || typeof text !== 'string') {
    return null;
  }

  const currencyValues = [...text.matchAll(/\$\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/g)];
  if (currencyValues.length > 0) {
    const parsedValues = currencyValues
      .map((entry) => Number(entry[1].replaceAll(',', '')))
      .filter((entry) => Number.isFinite(entry) && entry >= 0);
    if (parsedValues.length > 0) {
      return Math.max(...parsedValues);
    }
  }

  const plainNumbers = [...text.matchAll(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)/g)]
    .map((entry) => Number(entry[1].replaceAll(',', '')))
    .filter((entry) => Number.isFinite(entry) && entry >= 0);
  if (plainNumbers.length > 0) {
    return Math.max(...plainNumbers);
  }

  return null;
}

async function clickIfPresent(page, selectors, candidatePaths) {
  const selector = pickPrimarySelector(selectors, candidatePaths);
  if (!selector) {
    return false;
  }
  return safeClick(page, selector);
}

async function fillIfPresent(page, selectors, candidatePaths, value) {
  const selector = pickPrimarySelector(selectors, candidatePaths);
  if (!selector) {
    return false;
  }
  return safeFill(page, selector, value);
}

async function parseLivePremium(page, selectors) {
  const premiumSources = [
    'quote_summary.total_premium',
    'quote_summary.monthly_amount'
  ];

  for (const source of premiumSources) {
    const selector = getSelectorConfig(selectors, source);
    if (!selector) {
      continue;
    }

    const text = await safeReadText(page, {
      primary: selector.primary,
      fallbacks: selector.fallbacks
    });
    const value = parsePremiumFromText(text);
    if (value !== null) {
      return value;
    }
  }

  return null;
}

export async function fillDriverInfo(page, selectors, profile) {
  const fullName = String(profile.driver.fullName || '');
  const [firstName, ...rest] = fullName.split(' ');
  const lastName = rest.join(' ') || 'Driver';

  await safeFill(page, pickPrimarySelector(selectors, [
    'start.first_name',
    'driver_details.first_name',
    'drivers_all.first_name'
  ]), firstName);
  await safeFill(page, pickPrimarySelector(selectors, [
    'start.last_name',
    'driver_details.last_name',
    'drivers_all.last_name'
  ]), lastName);
  await safeFill(page, pickPrimarySelector(selectors, [
    'start.dob',
    'driver_details.dob',
    'drivers_all.date_of_birth'
  ]), profile.driver.dateOfBirth);
  await safeFill(page, pickPrimarySelector(selectors, [
    'start.email',
    'driver_details.email',
    'drivers_all.email_address'
  ]), profile.driver.email);

  await clickIfPresent(page, selectors, ['start.continue']);
}

export async function fillAddressInfo(page, selectors, profile) {
  await safeFill(page, pickPrimarySelector(selectors, ['address.zip']), profile.driver.zip);
  await clickIfPresent(page, selectors, ['address.start_quote', 'address.continue']);
}

export async function runProgressiveQuoteFlow({
  page,
  profile,
  vin,
  annualPremiumEstimate = 1200,
  dryRun = false
}) {
  if (!vin || typeof vin !== 'string') {
    throw new Error('runProgressiveQuoteFlow requires a VIN string.');
  }

  const normalizedAnnualEstimate = Number(annualPremiumEstimate);
  if (!Number.isFinite(normalizedAnnualEstimate) || normalizedAnnualEstimate < 0) {
    throw new Error('annualPremiumEstimate must be a non-negative number.');
  }

  if (dryRun) {
    return normalizeQuote(buildRawQuoteResult({
      vin,
      profile,
      annualPremium: normalizedAnnualEstimate
    }));
  }

  const selectors = await loadSelectors();
  await page.goto(QUOTE_URL, { waitUntil: 'domcontentloaded' });

  await fillDriverInfo(page, selectors, profile);
  await fillAddressInfo(page, selectors, profile);

  await clickIfPresent(page, selectors, ['vehicles_all.add_own']);
  await clickIfPresent(page, selectors, ['vehicles_all.continue']);

  await clickIfPresent(page, selectors, ['vehicle_new.vin_option']);
  await fillIfPresent(page, selectors, ['vehicle_new.vin_input'], vin);

  await clickIfPresent(page, selectors, ['vehicle_new.primary_use_personal']);
  await clickIfPresent(page, selectors, ['vehicle_new.own_or_lease_own']);
  await clickIfPresent(page, selectors, ['vehicle_new.how_long_less_1mo']);
  await clickIfPresent(page, selectors, ['vehicle_new.tracking_device_no']);
  await clickIfPresent(page, selectors, ['vehicle_new.save_vehicle']);
  await clickIfPresent(page, selectors, ['vehicle_new.continue']);

  await clickIfPresent(page, selectors, ['drivers_all.continue']);
  await clickIfPresent(page, selectors, ['driver_details.continue']);
  await clickIfPresent(page, selectors, ['final_details.continue']);

  if (profile.coverage.rentersBundle) {
    await safeSelect(page, pickPrimarySelector(selectors, ['bundling.renters_bundle_yes']), 'yes');
  }
  await clickIfPresent(page, selectors, ['bundling.auto_only']);

  const parsedAnnualPremium = await parseLivePremium(page, selectors);
  if (parsedAnnualPremium === null) {
    throw new Error('Progressive live quote did not expose a parseable premium on the rates page.');
  }

  const rawQuote = buildRawQuoteResult({
    vin,
    profile,
    annualPremium: parsedAnnualPremium
  });

  return normalizeQuote(rawQuote);
}
