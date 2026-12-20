import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, '..', 'search-config.json');

let cachedConfig = null;

const REQUIRED_FILTER_KEYS = [
  'drivetrain',
  'mpg_min',
  'body_style',
  'price_max',
  'mileage_max',
  'radius_miles',
  'zip',
  'year_min',
];

const SOURCE_KEYS = ['cars.com', 'carmax', 'carvana', 'dealers', 'facebook'];

export function loadConfig() {
  if (cachedConfig) return cachedConfig;
  const raw = readFileSync(CONFIG_PATH, 'utf-8');
  const parsed = JSON.parse(raw);
  validate(parsed);
  cachedConfig = parsed;
  return cachedConfig;
}

export function getFilters() {
  return { ...loadConfig().filters };
}

export function getFiltersWithOverrides(cliArgs = {}) {
  const filters = getFilters();

  if (cliArgs.awd !== undefined) {
    filters.drivetrain = cliArgs.awd ? 'AWD' : null;
  }
  if (cliArgs.mpg !== undefined) {
    filters.mpg_min = Number(cliArgs.mpg);
  }
  if (cliArgs.price !== undefined) {
    filters.price_max = Number(cliArgs.price);
  }
  if (cliArgs.mileage !== undefined) {
    filters.mileage_max = Number(cliArgs.mileage);
  }
  if (cliArgs.radius !== undefined) {
    filters.radius_miles = Number(cliArgs.radius);
  }
  if (cliArgs.zip !== undefined) {
    filters.zip = String(cliArgs.zip);
  }
  if (cliArgs.year !== undefined) {
    filters.year_min = Number(cliArgs.year);
  }
  if (cliArgs.body !== undefined) {
    filters.body_style = Array.isArray(cliArgs.body) ? cliArgs.body : [cliArgs.body];
  }

  return filters;
}

export function getDealers() {
  return loadConfig().dealers || {};
}

export function getEnabledSources() {
  const config = loadConfig();
  const sourceConfig = config.sources || {};
  return SOURCE_KEYS.filter((key) => {
    const node = sourceConfig[key];
    if (!node) {
      return key !== 'facebook';
    }
    return node.enabled !== false;
  });
}

function validate(config) {
  if (!config.filters || typeof config.filters !== 'object') {
    throw new Error('Missing "filters" object in config');
  }

  for (const key of REQUIRED_FILTER_KEYS) {
    if (config.filters[key] === undefined || config.filters[key] === null) {
      throw new Error(`Missing required filter key: "${key}"`);
    }
  }

  if (!Array.isArray(config.filters.body_style) || config.filters.body_style.length === 0) {
    throw new Error('filters.body_style must be a non-empty array');
  }

  if (!config.sources || typeof config.sources !== 'object') {
    throw new Error('Missing "sources" object in config');
  }

  for (const key of SOURCE_KEYS) {
    if (!config.sources[key] || typeof config.sources[key].enabled !== 'boolean') {
      throw new Error(`sources.${key}.enabled must be a boolean`);
    }
  }

  if (config.sources.facebook.enabled !== false) {
    throw new Error('sources.facebook.enabled must be false by default');
  }

  const dealers = config.dealers || {};
  for (const [id, dealer] of Object.entries(dealers)) {
    if (!dealer.name) throw new Error(`dealer ${id}: missing name`);
    if (!dealer.website) throw new Error(`dealer ${id}: missing website`);
    if (!dealer.platform) throw new Error(`dealer ${id}: missing platform`);
  }
}
