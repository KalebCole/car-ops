import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { validateDriverProfile } from '../../quote-schema.mjs';

export const DEFAULT_PROFILE_PATH = 'driver-profile.local.json';

export function resolveProfilePath(profilePath = DEFAULT_PROFILE_PATH, cwd = process.cwd()) {
  return resolve(cwd, profilePath);
}

export async function assertProfileFileExists(profilePath) {
  try {
    await access(profilePath, constants.F_OK | constants.R_OK);
  } catch {
    throw new Error(
      `Progressive adapter needs a local driver profile at "${profilePath}". ` +
      'Create it from driver-profile.example.json and include only your own data.'
    );
  }
}

export async function loadProfile(profilePath = DEFAULT_PROFILE_PATH) {
  const resolvedPath = resolveProfilePath(profilePath);
  await assertProfileFileExists(resolvedPath);

  const text = await readFile(resolvedPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Could not parse JSON profile file at "${resolvedPath}".`);
  }

  const validation = validateDriverProfile(parsed);
  if (!validation.valid) {
    throw new Error(
      `Invalid driver profile at "${resolvedPath}": ${validation.errors.join(' | ')}`
    );
  }

  return {
    path: resolvedPath,
    profile: parsed
  };
}

export function buildAdapterMetadata() {
  return {
    id: 'progressive',
    mode: 'playwright-cdp',
    supportsBundleComparison: true
  };
}
