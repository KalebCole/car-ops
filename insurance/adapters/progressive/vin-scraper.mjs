const VIN_PATTERN = /\b[A-HJ-NPR-Z0-9]{17}\b/g;

export function normalizeVin(vin) {
  const normalized = String(vin || '').trim().toUpperCase();
  if (!normalized.match(/^[A-HJ-NPR-Z0-9]{17}$/)) {
    return null;
  }
  return normalized;
}

export function extractVinsFromText(text) {
  const found = String(text || '').toUpperCase().match(VIN_PATTERN) || [];
  const normalized = found.map(normalizeVin).filter(Boolean);
  return [...new Set(normalized)];
}

export async function scrapeVinsFromUrls(urls) {
  if (!Array.isArray(urls)) {
    throw new Error('scrapeVinsFromUrls requires an array of URLs.');
  }

  const results = [];

  for (const url of urls) {
    const response = await fetch(url);
    if (!response.ok) {
      results.push({ url, vins: [], error: `HTTP ${response.status}` });
      continue;
    }

    const html = await response.text();
    const vins = extractVinsFromText(html);
    results.push({ url, vins, error: null });
  }

  return results;
}
