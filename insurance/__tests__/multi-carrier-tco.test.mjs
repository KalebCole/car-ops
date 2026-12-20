import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeQuote } from '../quote-schema.mjs';
import {
  buildCarrierComparisonTable,
  computeFiveYearTco,
  rankVehiclesByFiveYearTco
} from '../tco-ranker.mjs';

test('normalizeQuote infers source type and computes missing premiums', () => {
  const normalized = normalizeQuote({
    vin: '1hgcm82633a004352',
    carrier: 'insurify',
    sixMonthPremium: 620,
    bundledWithRentersOrHome: true
  });

  assert.equal(normalized.vin, '1HGCM82633A004352');
  assert.equal(normalized.sourceType, 'aggregator');
  assert.equal(normalized.annualPremium, 1240);
  assert.equal(normalized.sixMonthPremium, 620);
});

test('normalizeQuote rejects negative premium values', () => {
  assert.throws(
    () => normalizeQuote({
      vin: 'VIN123',
      carrier: 'progressive',
      sixMonthPremium: -10
    }),
    /sixMonthPremium must be a non-negative number/
  );

  assert.throws(
    () => normalizeQuote({
      vin: 'VIN123',
      carrier: 'geico',
      annualPremium: -1
    }),
    /annualPremium must be a non-negative number/
  );
});

test('normalizeQuote parses boolean string values safely', () => {
  const falseValues = ['false', '0', 'no'];
  for (const value of falseValues) {
    const quote = normalizeQuote({
      vin: 'VIN123',
      carrier: 'progressive',
      annualPremium: 1200,
      bundledWithRentersOrHome: value
    });
    assert.equal(quote.bundledWithRentersOrHome, false);
  }

  const trueQuote = normalizeQuote({
    vin: 'VIN123',
    carrier: 'progressive',
    annualPremium: 1200,
    bundledWithRentersOrHome: 'yes'
  });
  assert.equal(trueQuote.bundledWithRentersOrHome, true);
});

test('buildCarrierComparisonTable finds lowest annual and six-month rates', () => {
  const quotes = [
    { vin: 'A', carrier: 'progressive', annualPremium: 1700, sixMonthPremium: 850 },
    { vin: 'A', carrier: 'geico', annualPremium: 1500, sixMonthPremium: 760 },
    { vin: 'A', carrier: 'manual_broker', annualPremium: 1520, sixMonthPremium: 700 },
    { vin: 'B', carrier: 'the_zebra', annualPremium: 1100, sixMonthPremium: 560 },
    { vin: 'B', carrier: 'state_farm', annualPremium: 1200, sixMonthPremium: 600 }
  ];

  const table = buildCarrierComparisonTable(quotes);

  assert.ok(table.includes('A'));
  assert.ok(table.includes('geico'));
  assert.ok(table.includes('manual_broker'));
  assert.ok(table.includes('the_zebra'));
});

test('computeFiveYearTco returns itemized five-year totals', () => {
  const tco = computeFiveYearTco(
    { vin: 'VIN123', writtenOTD: 25000 },
    { vin: 'VIN123', carrier: 'progressive', annualPremium: 1400 },
    {
      annualFuelOrCharging: 1300,
      annualMaintenance: 900,
      annualRegistration: 220
    }
  );

  assert.equal(tco.breakdown.fiveYearInsurance, 7000);
  assert.equal(tco.breakdown.fiveYearFuelOrCharging, 6500);
  assert.equal(tco.breakdown.fiveYearMaintenance, 4500);
  assert.equal(tco.breakdown.fiveYearRegistration, 1100);
  assert.equal(tco.breakdown.totalFiveYearTco, 44100);
});

test('computeFiveYearTco validates writtenOTD and cost assumptions', () => {
  assert.throws(
    () => computeFiveYearTco(
      { vin: 'VIN123', writtenOTD: 'abc' },
      { vin: 'VIN123', carrier: 'progressive', annualPremium: 1400 },
      {
        annualFuelOrCharging: 1300,
        annualMaintenance: 900,
        annualRegistration: 220
      }
    ),
    /vehicle\.writtenOTD must be a finite non-negative number/
  );

  assert.throws(
    () => computeFiveYearTco(
      { vin: 'VIN123', writtenOTD: 22000 },
      { vin: 'VIN123', carrier: 'progressive', annualPremium: 1400 },
      {
        annualFuelOrCharging: -1,
        annualMaintenance: 900,
        annualRegistration: 220
      }
    ),
    /assumptions\.annualFuelOrCharging must be a finite non-negative number/
  );
});

test('rankVehiclesByFiveYearTco sorts vehicles by total cost ascending', () => {
  const vehicles = [
    {
      vin: 'VIN_A',
      writtenOTD: 30000,
      annualFuelOrCharging: 1200,
      annualMaintenance: 1000,
      annualRegistration: 250
    },
    {
      vin: 'VIN_B',
      writtenOTD: 26000,
      annualFuelOrCharging: 1500,
      annualMaintenance: 1200,
      annualRegistration: 250
    }
  ];

  const quotes = [
    { vin: 'VIN_A', carrier: 'progressive', annualPremium: 1800, sixMonthPremium: 900 },
    { vin: 'VIN_B', carrier: 'geico', annualPremium: 1500, sixMonthPremium: 750 }
  ];

  const rankings = rankVehiclesByFiveYearTco(vehicles, quotes);

  assert.equal(rankings.length, 2);
  assert.equal(rankings[0].rank, 1);
  assert.equal(rankings[0].vin, 'VIN_B');
  assert.equal(rankings[1].rank, 2);
  assert.equal(rankings[1].vin, 'VIN_A');
});
