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

function normalizeReferences(reference) {
  if (!reference) {
    return [];
  }

  if (typeof reference === 'string') {
    return [reference];
  }

  if (Array.isArray(reference)) {
    return reference.filter((value) => typeof value === 'string' && value.trim().length > 0);
  }

  if (typeof reference === 'object') {
    const values = [];
    if (typeof reference.primary === 'string') {
      values.push(reference.primary);
    }
    if (Array.isArray(reference.fallbacks)) {
      for (const fallback of reference.fallbacks) {
        if (typeof fallback === 'string') {
          values.push(fallback);
        }
      }
    }
    return values;
  }

  return [];
}

function isSelectorSyntax(reference) {
  if (typeof reference !== 'string') {
    return false;
  }
  const trimmed = reference.trim();
  if (!trimmed) {
    return false;
  }
  return (
    trimmed.startsWith('.') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('css=') ||
    trimmed.startsWith('xpath=') ||
    trimmed.startsWith('input') ||
    trimmed.startsWith('select') ||
    trimmed.startsWith('button')
  );
}

function buildLocator(page, reference) {
  if (isSelectorSyntax(reference)) {
    return page.locator(reference);
  }
  return page.getByLabel(reference, { exact: false });
}

function buildTextLocator(page, reference) {
  if (isSelectorSyntax(reference)) {
    return page.locator(reference);
  }
  return page.getByText(reference, { exact: false });
}

export async function safeFill(page, reference, value) {
  if (value === undefined || value === null || value === '') {
    return false;
  }

  const attempts = normalizeReferences(reference);
  for (const attempt of attempts) {
    try {
      await buildLocator(page, attempt).first().fill(String(value));
      return true;
    } catch {
      // try next candidate
    }
  }

  return false;
}

export async function safeSelect(page, reference, value) {
  if (value === undefined || value === null || value === '') {
    return false;
  }

  const attempts = normalizeReferences(reference);
  for (const attempt of attempts) {
    try {
      await buildLocator(page, attempt).first().selectOption(String(value));
      return true;
    } catch {
      // try next candidate
    }
  }

  return false;
}

export async function safeClick(page, reference) {
  const attempts = normalizeReferences(reference);
  for (const attempt of attempts) {
    try {
      await buildTextLocator(page, attempt).first().click();
      return true;
    } catch {
      // try next candidate
    }
  }

  return false;
}

export async function safeReadText(page, reference) {
  const attempts = normalizeReferences(reference);
  for (const attempt of attempts) {
    try {
      const text = await buildTextLocator(page, attempt).first().textContent();
      if (typeof text === 'string' && text.trim().length > 0) {
        return text.trim();
      }
    } catch {
      // try next candidate
    }
  }

  return null;
}
