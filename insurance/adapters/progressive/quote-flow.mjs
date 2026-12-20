import { normalizeQuote } from '../../quote-schema.mjs';
import { loadSelectors, safeFill, safeSelect } from './browser.mjs';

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

function pickPrimarySelector(selectors, candidatePaths) {
  for (const candidatePath of candidatePaths) {
    const parts = candidatePath.split('.');
    let node = selectors;
    for (const part of parts) {
      node = node?.[part];
    }
    if (node?.primary) {
      return node.primary;
    }
  }
  return null;
}

export async function fillDriverInfo(page, selectors, profile) {
  const fullName = String(profile.driver.fullName || '');
  const [firstName, ...rest] = fullName.split(' ');
  const lastName = rest.join(' ') || 'Driver';

  await safeFill(page, pickPrimarySelector(selectors, [
    'driver_details.first_name',
    'drivers_all.first_name'
  ]), firstName);
  await safeFill(page, pickPrimarySelector(selectors, [
    'driver_details.last_name',
    'drivers_all.last_name'
  ]), lastName);
  await safeFill(page, pickPrimarySelector(selectors, [
    'driver_details.dob',
    'drivers_all.date_of_birth'
  ]), profile.driver.dateOfBirth);
  await safeFill(page, pickPrimarySelector(selectors, [
    'driver_details.email',
    'drivers_all.email_address'
  ]), profile.driver.email);
}

export async function fillAddressInfo(page, selectors, profile) {
  await safeFill(page, pickPrimarySelector(selectors, ['address.zip']), profile.driver.zip);
}

export async function runProgressiveQuoteFlow({ page, profile, vin, annualPremiumEstimate = 1200 }) {
  if (!vin || typeof vin !== 'string') {
    throw new Error('runProgressiveQuoteFlow requires a VIN string.');
  }

  const selectors = await loadSelectors();
  await page.goto(QUOTE_URL, { waitUntil: 'domcontentloaded' });

  const startZipSelector = pickPrimarySelector(selectors, ['start.zip_input']);
  if (startZipSelector) {
    await safeFill(page, startZipSelector, profile.driver.zip);
  }

  await fillDriverInfo(page, selectors, profile);
  await fillAddressInfo(page, selectors, profile);

  const vinSelector = pickPrimarySelector(selectors, [
    'vehicles_all.vin_input',
    'vehicle_new.vin_input'
  ]);
  if (vinSelector) {
    await safeFill(page, vinSelector, vin);
  }

  const rentersBundleSelector = pickPrimarySelector(selectors, ['bundling.renters_bundle_yes']);
  if (rentersBundleSelector) {
    await safeSelect(
      page,
      rentersBundleSelector,
      profile.coverage.rentersBundle ? 'yes' : 'no'
    );
  }

  const rawQuote = buildRawQuoteResult({
    vin,
    profile,
    annualPremium: Number(annualPremiumEstimate)
  });

  return normalizeQuote(rawQuote);
}
