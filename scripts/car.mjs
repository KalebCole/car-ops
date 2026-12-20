#!/usr/bin/env node

import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFiltersWithOverrides } from './lib/config.mjs';
import { runSearch } from './lib/search.mjs';
import { enrichListings } from './lib/enrich.mjs';
import { scoreListings } from './lib/score.mjs';
import { decodeVin, fetchRecallsByVehicle } from './lib/nhtsa.mjs';
import { createLeadsStore } from './lib/leads-store.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, 'search-config.json');

const MAIN_HELP = `
Usage: car <command> [flags]

Commands:
  search      Search inventory across configured sources
  enrich      Enrich listings with deal signals
  score       Score and rank listings
  vin         Decode a VIN with optional recalls lookup
  leads       Track listing changes in local SQLite storage
  config      Show current search config JSON

Global flags:
  -h, --help      Show help
  -j, --json      Output compact JSON (default)
  --pretty        Pretty-print JSON output
  --csv           Output CSV (for array data)
  -v, --verbose   Verbose logging to stderr
  --dry-run       Show what would run without network work
`.trim();

const COMMAND_HELP = {
  search: `
Usage: car search [flags]

Flags:
  --awd             Require AWD
  --mpg <min>       Minimum MPG
  --body <styles>   Comma-separated body styles
  --price <max>     Maximum listing price
  --miles <max>     Maximum mileage
  --radius <miles>  Search radius
  --zip <zip>       Search zip code
  --year <min>      Minimum year
  --source <name>   One source key: cars.com, carmax, carvana, dealers, facebook
`.trim(),
  enrich: `
Usage: car enrich [--input <file>] [--skip-cached]
`.trim(),
  score: `
Usage: car score [--input <file>] [--grade <A|B|C|D>] [--top <n>]
`.trim(),
  vin: `
Usage: car vin <vin> [--recalls]
`.trim(),
  leads: `
Usage: car leads [--input <file>] [--db <path>] [--export <path>]
`.trim(),
  config: `
Usage: car config
`.trim(),
};

const GLOBAL_OPTIONS = {
  help: { type: 'boolean', short: 'h', default: false },
  json: { type: 'boolean', short: 'j', default: false },
  pretty: { type: 'boolean', default: false },
  csv: { type: 'boolean', default: false },
  verbose: { type: 'boolean', short: 'v', default: false },
  'dry-run': { type: 'boolean', default: false },
};

const COMMAND_OPTIONS = {
  search: {
    awd: { type: 'boolean' },
    mpg: { type: 'string' },
    body: { type: 'string' },
    price: { type: 'string' },
    miles: { type: 'string' },
    radius: { type: 'string' },
    zip: { type: 'string' },
    year: { type: 'string' },
    source: { type: 'string' },
  },
  enrich: {
    input: { type: 'string' },
    'skip-cached': { type: 'boolean', default: false },
  },
  score: {
    input: { type: 'string' },
    grade: { type: 'string' },
    top: { type: 'string' },
  },
  vin: {
    recalls: { type: 'boolean', default: false },
  },
  leads: {
    input: { type: 'string' },
    db: { type: 'string', default: join(__dirname, 'data', 'leads.sqlite') },
    export: { type: 'string', default: join(__dirname, 'data', 'leads.json') },
  },
  config: {},
};

function log(message) {
  process.stderr.write(`${message}\n`);
}

function vlog(ctx, message) {
  if (ctx.verbose) {
    process.stderr.write(`[verbose] ${message}\n`);
  }
}

function output(ctx, data) {
  if (ctx.csv) {
    process.stdout.write(jsonToCsv(data));
    return;
  }
  if (ctx.pretty) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(data)}\n`);
}

function readJsonInput(inputPath) {
  if (inputPath) {
    return JSON.parse(readFileSync(inputPath, 'utf-8'));
  }
  return JSON.parse(readFileSync(process.stdin.fd, 'utf-8'));
}

function jsonToCsv(data) {
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length === 0) return '';
  const keys = Object.keys(rows[0]);
  const header = keys.map(csvEscape).join(',');
  const lines = rows.map((row) => keys.map((key) => csvEscape(row[key] ?? '')).join(','));
  return `${[header, ...lines].join('\n')}\n`;
}

function csvEscape(value) {
  const text = String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

async function withBrowser(ctx, callback) {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    log('Error: playwright is not installed. Run npm install.');
    process.exit(1);
  }

  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--disable-http2', '--disable-blink-features=AutomationControlled'],
  });

  try {
    return await callback(browser);
  } finally {
    await browser.close();
  }
}

async function handleSearch(ctx) {
  const overrides = {};
  if (ctx.flags.awd !== undefined) overrides.awd = ctx.flags.awd;
  if (ctx.flags.mpg !== undefined) overrides.mpg = ctx.flags.mpg;
  if (ctx.flags.body !== undefined) overrides.body = ctx.flags.body.split(',').map((item) => item.trim());
  if (ctx.flags.price !== undefined) overrides.price = ctx.flags.price;
  if (ctx.flags.miles !== undefined) overrides.mileage = ctx.flags.miles;
  if (ctx.flags.radius !== undefined) overrides.radius = ctx.flags.radius;
  if (ctx.flags.zip !== undefined) overrides.zip = ctx.flags.zip;
  if (ctx.flags.year !== undefined) overrides.year = ctx.flags.year;

  const filters = getFiltersWithOverrides(overrides);

  if (ctx.dryRun) {
    const listings = await runSearch(null, filters, {
      source: ctx.flags.source,
      dryRun: true,
      log,
      vlog: (message) => vlog(ctx, message),
    });
    output(ctx, listings);
    return;
  }

  const listings = await withBrowser(ctx, (browser) => runSearch(browser, filters, {
    source: ctx.flags.source,
    dryRun: false,
    log,
    vlog: (message) => vlog(ctx, message),
  }));

  output(ctx, listings);
}

async function handleEnrich(ctx) {
  const listings = readJsonInput(ctx.flags.input);

  if (ctx.dryRun) {
    log(`[DRY RUN] Would enrich ${listings.length} listing(s)`);
    output(ctx, listings);
    return;
  }

  const enriched = await withBrowser(ctx, (browser) => enrichListings(listings, {
    browser,
    skipCached: ctx.flags['skip-cached'],
    verbose: ctx.verbose,
  }));

  output(ctx, enriched);
}

async function handleScore(ctx) {
  const listings = readJsonInput(ctx.flags.input);
  let scored = scoreListings(listings);

  if (ctx.flags.grade) {
    const minGrade = String(ctx.flags.grade).toUpperCase();
    const rank = { A: 4, B: 3, C: 2, D: 1 };
    if (!rank[minGrade]) {
      throw new Error('Invalid grade. Use A, B, C, or D.');
    }
    scored = scored.filter((item) => rank[item.dealGrade] >= rank[minGrade]);
  }

  if (ctx.flags.top) {
    const top = Number(ctx.flags.top);
    if (!Number.isInteger(top) || top < 1) {
      throw new Error('--top must be a positive integer');
    }
    scored = scored.slice(0, top);
  }

  output(ctx, scored);
}

async function handleVin(ctx) {
  const vin = ctx.positionals[0];
  if (!vin) {
    throw new Error('VIN is required. Usage: car vin <vin> [--recalls]');
  }

  if (ctx.dryRun) {
    output(ctx, { vin: vin.toUpperCase(), dryRun: true });
    return;
  }

  const decoded = await decodeVin(vin);
  if (!ctx.flags.recalls) {
    output(ctx, decoded);
    return;
  }

  if (!decoded.make || !decoded.model || !decoded.modelYear) {
    output(ctx, {
      decoded,
      recalls: null,
      warning: 'Could not derive make/model/year for recalls lookup',
    });
    return;
  }

  const recalls = await fetchRecallsByVehicle({
    make: decoded.make,
    model: decoded.model,
    modelYear: decoded.modelYear,
  });

  output(ctx, { decoded, recalls });
}

async function handleLeads(ctx) {
  const listings = readJsonInput(ctx.flags.input);
  if (!Array.isArray(listings)) {
    throw new Error('Input must be a JSON array of listings');
  }

  const store = createLeadsStore(ctx.flags.db);
  try {
    const summary = store.scan(listings);
    const exportResult = store.exportLeadsJson(ctx.flags.export);
    output(ctx, {
      dbPath: ctx.flags.db,
      exportPath: exportResult.outputPath,
      exportCount: exportResult.count,
      summary,
    });
  } finally {
    store.close();
  }
}

function handleConfig(ctx) {
  const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
  output(ctx, config);
}

const HANDLERS = {
  search: handleSearch,
  enrich: handleEnrich,
  score: handleScore,
  vin: handleVin,
  leads: handleLeads,
  config: handleConfig,
};

function buildCtx(command, parsed) {
  const flags = parsed.values;
  return {
    command,
    flags,
    positionals: parsed.positionals,
    verbose: flags.verbose,
    dryRun: flags['dry-run'],
    pretty: flags.pretty,
    csv: flags.csv,
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];

  if (!command || command === '--help' || command === '-h') {
    log(MAIN_HELP);
    process.exit(0);
  }

  if (!HANDLERS[command]) {
    log(`Unknown command: ${command}`);
    log('');
    log(MAIN_HELP);
    process.exit(1);
  }

  const options = { ...GLOBAL_OPTIONS, ...(COMMAND_OPTIONS[command] || {}) };
  let parsed;
  try {
    parsed = parseArgs({
      args: argv.slice(1),
      options,
      strict: true,
      allowPositionals: true,
    });
  } catch (error) {
    log(`Error: ${error.message}`);
    log('');
    log(COMMAND_HELP[command] || MAIN_HELP);
    process.exit(1);
  }

  if (parsed.values.help) {
    log(COMMAND_HELP[command] || MAIN_HELP);
    process.exit(0);
  }

  const ctx = buildCtx(command, parsed);
  vlog(ctx, `Command: ${command}`);
  vlog(ctx, `Flags: ${JSON.stringify(parsed.values)}`);

  try {
    await HANDLERS[command](ctx);
  } catch (error) {
    log(`Fatal error in '${command}': ${error.message}`);
    if (ctx.verbose && error?.stack) {
      log(error.stack);
    }
    process.exit(1);
  }
}

main();
