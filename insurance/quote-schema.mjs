const REQUIRED_COVERAGE_FIELDS = [
  'bodilyInjury',
  'propertyDamage',
  'uninsuredMotorist',
  'comprehensiveDeductible',
  'collisionDeductible',
  'rentalReimbursement',
  'roadsideAssistance',
  'rentersBundle'
];

const REQUIRED_CARRIERS = [
  'progressive',
  'geico',
  'state_farm',
  'liberty_mutual',
  'usaa',
  'insurify',
  'the_zebra',
  'manual_broker'
];

const DIRECT_CARRIERS = new Set([
  'progressive',
  'geico',
  'state_farm',
  'liberty_mutual',
  'usaa'
]);

const AGGREGATOR_CARRIERS = new Set(['insurify', 'the_zebra']);

const MANUAL_BROKER_CARRIERS = new Set(['manual_broker']);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseBooleanValue(value) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    if (value === 1) {
      return true;
    }
    if (value === 0) {
      return false;
    }
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'y'].includes(normalized)) {
      return true;
    }
    if (['false', '0', 'no', 'n', ''].includes(normalized)) {
      return false;
    }
  }

  return Boolean(value);
}

function inferSourceType(carrier) {
  if (MANUAL_BROKER_CARRIERS.has(carrier)) {
    return 'manual_broker';
  }
  if (AGGREGATOR_CARRIERS.has(carrier)) {
    return 'aggregator';
  }
  if (DIRECT_CARRIERS.has(carrier)) {
    return 'direct';
  }
  return 'direct';
}

export function validateDriverProfile(profile) {
  const errors = [];

  if (!profile || typeof profile !== 'object') {
    return {
      valid: false,
      errors: ['Profile must be an object.']
    };
  }

  if (!profile.driver || typeof profile.driver !== 'object') {
    errors.push('driver object is required.');
  } else {
    if (!isNonEmptyString(profile.driver.fullName)) {
      errors.push('driver.fullName is required.');
    }
    if (!isNonEmptyString(profile.driver.dateOfBirth)) {
      errors.push('driver.dateOfBirth is required.');
    }
    if (!isNonEmptyString(profile.driver.zip)) {
      errors.push('driver.zip is required.');
    }
    if (!isNonEmptyString(profile.driver.email)) {
      errors.push('driver.email is required.');
    }
  }

  if (!profile.coverage || typeof profile.coverage !== 'object') {
    errors.push('coverage object is required.');
  } else {
    for (const field of REQUIRED_COVERAGE_FIELDS) {
      if (!(field in profile.coverage)) {
        errors.push(`coverage.${field} is required.`);
      }
    }

    for (const numericField of ['comprehensiveDeductible', 'collisionDeductible']) {
      const value = Number(profile.coverage[numericField]);
      if (!Number.isFinite(value) || value < 0) {
        errors.push(`coverage.${numericField} must be a non-negative number.`);
      }
    }

    for (const booleanField of ['rentalReimbursement', 'roadsideAssistance', 'rentersBundle']) {
      if (typeof profile.coverage[booleanField] !== 'boolean') {
        errors.push(`coverage.${booleanField} must be a boolean.`);
      }
    }
  }

  if (!Array.isArray(profile.carriersToShop)) {
    errors.push('carriersToShop must be an array.');
  } else {
    const seen = new Set(profile.carriersToShop);
    for (const carrier of REQUIRED_CARRIERS) {
      if (!seen.has(carrier)) {
        errors.push(`carriersToShop must include "${carrier}".`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function normalizeQuote(rawQuote) {
  if (!rawQuote || typeof rawQuote !== 'object') {
    throw new Error('Quote payload must be an object.');
  }

  const normalizedCarrier = String(rawQuote.carrier || '').trim().toLowerCase();
  if (!normalizedCarrier) {
    throw new Error('Quote is missing required field: carrier.');
  }

  const sixMonthPremium = toNumberOrNull(rawQuote.sixMonthPremium);
  const annualPremium = toNumberOrNull(rawQuote.annualPremium);

  if (sixMonthPremium === null && annualPremium === null) {
    throw new Error('Quote must include sixMonthPremium or annualPremium.');
  }

  if (sixMonthPremium !== null && sixMonthPremium < 0) {
    throw new Error('Quote sixMonthPremium must be a non-negative number.');
  }

  if (annualPremium !== null && annualPremium < 0) {
    throw new Error('Quote annualPremium must be a non-negative number.');
  }

  const computedSixMonthPremium = sixMonthPremium ?? annualPremium / 2;
  const computedAnnualPremium = annualPremium ?? sixMonthPremium * 2;

  const sourceType = rawQuote.sourceType || inferSourceType(normalizedCarrier);
  if (!['direct', 'aggregator', 'manual_broker'].includes(sourceType)) {
    throw new Error('Quote sourceType must be direct, aggregator, or manual_broker.');
  }

  const quotedAt = rawQuote.quotedAt || new Date().toISOString();
  const date = new Date(quotedAt);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Quote quotedAt must be a valid ISO date or date-like string.');
  }

  return {
    vin: isNonEmptyString(rawQuote.vin) ? rawQuote.vin.trim().toUpperCase() : null,
    carrier: normalizedCarrier,
    sourceType,
    sixMonthPremium: Number(computedSixMonthPremium.toFixed(2)),
    annualPremium: Number(computedAnnualPremium.toFixed(2)),
    coverageTier: isNonEmptyString(rawQuote.coverageTier) ? rawQuote.coverageTier.trim() : 'standard',
    bundledWithRentersOrHome: parseBooleanValue(rawQuote.bundledWithRentersOrHome),
    quotedAt: date.toISOString(),
    notes: isNonEmptyString(rawQuote.notes) ? rawQuote.notes.trim() : ''
  };
}

export const quoteSchema = {
  requiredCoverageFields: [...REQUIRED_COVERAGE_FIELDS],
  requiredCarriers: [...REQUIRED_CARRIERS],
  normalizeQuote,
  validateDriverProfile
};
