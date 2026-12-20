import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SELECTORS_PATH = join(__dirname, 'selectors.json');

export async function loadSelectors(path = SELECTORS_PATH) {
  const text = await readFile(path, 'utf8');
  return JSON.parse(text);
}

export async function launchBrowserSession(options = {}) {
  const { headless = true } = options;

  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    throw new Error(
      'Playwright is required for the Progressive adapter. Install it before running live quotes.'
    );
  }

  const browser = await chromium.launch({ headless });
  const page = await browser.newPage();
  return { browser, page };
}

export async function withBrowserSession(options, callback) {
  const session = await launchBrowserSession(options);
  try {
    return await callback(session);
  } finally {
    await session.browser.close();
  }
}

export async function safeFill(page, selector, value) {
  if (value === undefined || value === null || value === '') {
    return false;
  }
  await page.fill(selector, String(value));
  return true;
}

export async function safeSelect(page, selector, value) {
  if (value === undefined || value === null || value === '') {
    return false;
  }
  await page.selectOption(selector, String(value));
  return true;
}
