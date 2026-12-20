import { normalizeQuote } from './quote-schema.mjs';

function toMoney(value) {
  return `$${Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function parseNonNegativeNumber(value, fieldName) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldName} must be a finite non-negative number.`);
  }
  return parsed;
}

function getLowestQuotePerVin(quotes) {
  const grouped = new Map();
  for (const raw of quotes) {
    const quote = normalizeQuote(raw);
    if (!quote.vin) {
      continue;
    }

    const existing = grouped.get(quote.vin) || [];
    existing.push(quote);
    grouped.set(quote.vin, existing);
  }

  const lowestByVin = new Map();
  for (const [vin, vinQuotes] of grouped.entries()) {
    const lowestAnnual = vinQuotes.reduce((best, current) => {
      if (!best || current.annualPremium < best.annualPremium) {
        return current;
      }
      return best;
    }, null);

    const lowestSixMonth = vinQuotes.reduce((best, current) => {
      if (!best || current.sixMonthPremium < best.sixMonthPremium) {
        return current;
      }
      return best;
    }, null);

    lowestByVin.set(vin, {
      allQuotes: vinQuotes,
      lowestAnnual,
      lowestSixMonth
    });
  }

  return lowestByVin;
}

export function buildCarrierComparisonTable(quotes) {
  const lowestByVin = getLowestQuotePerVin(quotes);
  const rows = [...lowestByVin.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const lines = [
    '| VIN | Lowest Annual Carrier | Lowest Annual | Lowest 6-Mo Carrier | Lowest 6-Mo | Quote Count |',
    '| --- | --- | ---: | --- | ---: | ---: |'
  ];

  for (const [vin, stats] of rows) {
    lines.push([
      `| ${vin}`,
      `${stats.lowestAnnual.carrier}`,
      `${toMoney(stats.lowestAnnual.annualPremium)}`,
      `${stats.lowestSixMonth.carrier}`,
      `${toMoney(stats.lowestSixMonth.sixMonthPremium)}`,
      `${stats.allQuotes.length} |`
    ].join(' | '));
  }

  return lines.join('\n');
}

export function computeFiveYearTco(vehicle, lowestQuote, assumptions) {
  if (!vehicle || typeof vehicle !== 'object') {
    throw new Error('vehicle is required.');
  }
  if (!lowestQuote || typeof lowestQuote !== 'object') {
    throw new Error('lowestQuote is required.');
  }
  if (!assumptions || typeof assumptions !== 'object') {
    throw new Error('assumptions are required.');
  }

  const writtenOTD = parseNonNegativeNumber(vehicle.writtenOTD, 'vehicle.writtenOTD');
  const annualInsurance = parseNonNegativeNumber(lowestQuote.annualPremium, 'lowestQuote.annualPremium');
  const annualFuelOrCharging = parseNonNegativeNumber(
    assumptions.annualFuelOrCharging ?? 0,
    'assumptions.annualFuelOrCharging'
  );
  const annualMaintenance = parseNonNegativeNumber(
    assumptions.annualMaintenance ?? 0,
    'assumptions.annualMaintenance'
  );
  const annualRegistration = parseNonNegativeNumber(
    assumptions.annualRegistration ?? 0,
    'assumptions.annualRegistration'
  );

  const parts = {
    writtenOTD,
    fiveYearInsurance: annualInsurance * 5,
    fiveYearFuelOrCharging: annualFuelOrCharging * 5,
    fiveYearMaintenance: annualMaintenance * 5,
    fiveYearRegistration: annualRegistration * 5
  };

  const totalFiveYearTco = Object.values(parts).reduce((sum, value) => sum + value, 0);

  return {
    vin: vehicle.vin ?? lowestQuote.vin ?? null,
    carrier: lowestQuote.carrier,
    annualInsurance,
    assumptions: {
      annualFuelOrCharging,
      annualMaintenance,
      annualRegistration
    },
    breakdown: {
      ...parts,
      totalFiveYearTco
    }
  };
}

export function rankVehiclesByFiveYearTco(vehicles, quotes, defaultAssumptions = {}) {
  const lowestByVin = getLowestQuotePerVin(quotes);
  const rankings = [];

  for (const vehicle of vehicles) {
    const vin = String(vehicle.vin || '').trim().toUpperCase();
    const quoteStats = lowestByVin.get(vin);
    if (!quoteStats) {
      continue;
    }

    const assumptions = {
      annualFuelOrCharging: vehicle.annualFuelOrCharging ?? defaultAssumptions.annualFuelOrCharging ?? 0,
      annualMaintenance: vehicle.annualMaintenance ?? defaultAssumptions.annualMaintenance ?? 0,
      annualRegistration: vehicle.annualRegistration ?? defaultAssumptions.annualRegistration ?? 0
    };

    const result = computeFiveYearTco(
      {
        ...vehicle,
        vin,
        writtenOTD: vehicle.writtenOTD
      },
      quoteStats.lowestAnnual,
      assumptions
    );

    rankings.push(result);
  }

  rankings.sort((a, b) => a.breakdown.totalFiveYearTco - b.breakdown.totalFiveYearTco);

  return rankings.map((entry, index) => ({
    rank: index + 1,
    ...entry
  }));
}
