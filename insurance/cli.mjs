#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { validateDriverProfile, normalizeQuote } from './quote-schema.mjs';
import {
  buildCarrierComparisonTable,
  rankVehiclesByFiveYearTco
} from './tco-ranker.mjs';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }

    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
      continue;
    }

    args[key] = next;
    i += 1;
  }
  return args;
}

async function readJson(path) {
  const text = await readFile(path, 'utf8');
  return JSON.parse(text);
}

function printUsage() {
  console.log(`Usage:
  node insurance/cli.mjs --validate-profile <path>
  node insurance/cli.mjs --compare <quotes.json>
  node insurance/cli.mjs --rank-tco <vehicles.json> --quotes <quotes.json> [--assumptions <assumptions.json>]`);
}

async function run() {
  const args = parseArgs(process.argv.slice(2));

  if (args['validate-profile']) {
    const profilePath = args['validate-profile'];
    const profile = await readJson(profilePath);
    const result = validateDriverProfile(profile);

    if (!result.valid) {
      console.error('Profile validation failed:');
      for (const error of result.errors) {
        console.error(`- ${error}`);
      }
      process.exitCode = 1;
      return;
    }

    console.log(`Profile is valid: ${profilePath}`);
    return;
  }

  if (args.compare) {
    const quotes = await readJson(args.compare);
    if (!Array.isArray(quotes)) {
      throw new Error('Quotes file must contain an array.');
    }
    const normalized = quotes.map(normalizeQuote);
    console.log(buildCarrierComparisonTable(normalized));
    return;
  }

  if (args['rank-tco']) {
    const vehicles = await readJson(args['rank-tco']);
    const quotesPath = args.quotes;
    if (!quotesPath) {
      throw new Error('--quotes is required with --rank-tco.');
    }

    const quotes = await readJson(quotesPath);
    if (!Array.isArray(vehicles) || !Array.isArray(quotes)) {
      throw new Error('Vehicles and quotes files must each contain an array.');
    }

    const assumptions = args.assumptions ? await readJson(args.assumptions) : {};
    const ranked = rankVehiclesByFiveYearTco(vehicles, quotes, assumptions);

    if (ranked.length === 0) {
      console.log('No rankings produced. Confirm vehicles have VINs and matching quotes.');
      return;
    }

    console.log('| Rank | VIN | Carrier | 5-Year TCO | Written OTD | 5-Year Insurance | 5-Year Fuel/Charging | 5-Year Maintenance | 5-Year Registration |');
    console.log('| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');

    for (const row of ranked) {
      const breakdown = row.breakdown;
      console.log([
        `| ${row.rank}`,
        `${row.vin ?? 'N/A'}`,
        `${row.carrier}`,
        `$${breakdown.totalFiveYearTco.toFixed(2)}`,
        `$${breakdown.writtenOTD.toFixed(2)}`,
        `$${breakdown.fiveYearInsurance.toFixed(2)}`,
        `$${breakdown.fiveYearFuelOrCharging.toFixed(2)}`,
        `$${breakdown.fiveYearMaintenance.toFixed(2)}`,
        `$${breakdown.fiveYearRegistration.toFixed(2)} |`
      ].join(' | '));
    }
    return;
  }

  printUsage();
}

run().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
