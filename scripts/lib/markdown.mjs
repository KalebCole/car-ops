/**
 * Markdown helpers for reading/writing the ## Live Inventory section
 * of candidate markdown files.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Parse a price string like "$29,995", "N/A", or "$32,088" into a number or null.
 */
function parsePrice(raw) {
  const s = raw.trim();
  if (s === 'N/A' || s === '' || s === '-') return null;
  return Number(s.replace(/[$,]/g, ''));
}

/**
 * Parse a mileage string like "27,652", "52K", "N/A" into a number or null.
 */
function parseMiles(raw) {
  const s = raw.trim();
  if (s === 'N/A' || s === '' || s === '-') return null;
  if (/^\d+K$/i.test(s)) return Number(s.replace(/K/i, '')) * 1000;
  return Number(s.replace(/,/g, ''));
}

/**
 * Extract the link URL from a markdown link like "[View](https://...)"
 */
function parseLink(raw) {
  const m = raw.trim().match(/\[.*?\]\((.*?)\)/);
  return m ? m[1] : raw.trim();
}

/**
 * Parse a days on lot string like "45", "-" into a number or null.
 */
function parseDaysOnLot(raw) {
  const s = raw.trim();
  if (s === '-' || s === 'N/A' || s === '') return null;
  return Number(s);
}

/**
 * Parse a price drop string like "-$2,320", "-" into a number or null.
 */
function parsePriceDrop(raw) {
  const s = raw.trim();
  if (s === '-' || s === 'N/A' || s === '') return null;
  const match = s.match(/-?\$?([\d,]+)/);
  return match ? Number(match[1].replace(/,/g, '')) : null;
}

/**
 * Extract listings from a candidate's ## Live Inventory section.
 *
 * @param {string} markdownContent - Full markdown file content
 * @returns {{ header: string, listings: Array<{num: number, year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string, daysOnLot?: number|null, priceDropTotal?: number|null}>, summary: string }}
 */
export function parseInventory(markdownContent) {
  const lines = markdownContent.split('\n');

  // Find the ## Live Inventory heading
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^## Live Inventory/.test(lines[i])) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    return { header: '', listings: [], summary: '' };
  }

  // Find the end of the inventory section (next ## heading or EOF)
  let endIdx = lines.length;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  const sectionLines = lines.slice(headerIdx, endIdx);
  const header = sectionLines[0];

  const listings = [];
  let summary = '';

  for (const line of sectionLines) {
    // Match table data rows (start with | followed by a number)
    const rowMatch = line.match(/^\|\s*(\d+)\s*\|/);
    if (rowMatch) {
      // Split on | and trim, ignoring leading/trailing empty cells
      const cells = line.split('|').map(c => c.trim()).filter((_, i, arr) => i > 0 && i < arr.length - 1);
      
      // Handle both formats: with price history (10 cols) and without (8 cols)
      if (cells.length >= 10) {
        // New format: [num, year, trim, price, miles, days, drop, dealer, source, link]
        listings.push({
          num: Number(cells[0]),
          year: Number(cells[1]),
          trim: cells[2],
          price: parsePrice(cells[3]),
          miles: parseMiles(cells[4]),
          daysOnLot: parseDaysOnLot(cells[5]),
          priceDropTotal: parsePriceDrop(cells[6]),
          dealer: cells[7],
          source: cells[8],
          link: parseLink(cells[9]),
        });
      } else if (cells.length >= 8) {
        // Legacy format: [num, year, trim, price, miles, dealer, source, link]
        listings.push({
          num: Number(cells[0]),
          year: Number(cells[1]),
          trim: cells[2],
          price: parsePrice(cells[3]),
          miles: parseMiles(cells[4]),
          dealer: cells[5],
          source: cells[6],
          link: parseLink(cells[7]),
        });
      }
    }

    // Match summary line (starts with **Total)
    if (/^\*\*Total listings/.test(line)) {
      summary = line;
    }
  }

  // Parse price history details section if present
  const priceHistoryStartIdx = sectionLines.findIndex(l => /^### Price History Details/.test(l));
  if (priceHistoryStartIdx !== -1) {
    let currentListingIdx = null;
    let currentHistory = [];
    
    for (let i = priceHistoryStartIdx + 1; i < sectionLines.length; i++) {
      const line = sectionLines[i];
      
      // Match listing header: **#1: 2022 Kia EV6 Wind @ Gresham Honda** (50 days on lot, -$2,320 total)
      const headerMatch = line.match(/^\*\*#(\d+):/);
      if (headerMatch) {
        // Save previous listing's history
        if (currentListingIdx !== null && currentHistory.length > 0) {
          const listing = listings.find(l => l.num === currentListingIdx);
          if (listing) {
            listing.priceHistory = currentHistory;
          }
        }
        currentListingIdx = Number(headerMatch[1]);
        currentHistory = [];
        continue;
      }
      
      // Match price history row: | 02/21/26 | Price drop $500 | $22,422 |
      const rowMatch = line.match(/^\|\s*(\d{2}\/\d{2}\/\d{2})\s*\|\s*(.+?)\s*\|\s*\$([\d,]+)\s*\|/);
      if (rowMatch && currentListingIdx !== null) {
        currentHistory.push({
          date: rowMatch[1],
          change: rowMatch[2].trim(),
          price: Number(rowMatch[3].replace(/,/g, '')),
        });
      }
    }
    
    // Save last listing's history
    if (currentListingIdx !== null && currentHistory.length > 0) {
      const listing = listings.find(l => l.num === currentListingIdx);
      if (listing) {
        listing.priceHistory = currentHistory;
      }
    }
  }

  return { header, listings, summary };
}

/**
 * Format a price number as "$29,995" or "N/A".
 */
function formatPrice(price) {
  if (price == null) return 'N/A';
  return '$' + price.toLocaleString('en-US');
}

/**
 * Format a mileage number as "27,652" or "N/A".
 */
function formatMiles(miles) {
  if (miles == null) return 'N/A';
  return miles.toLocaleString('en-US');
}

/**
 * Format a date as "MMM DD, YYYY".
 */
function formatDate(date) {
  const month = MONTHS[date.getMonth()];
  const day = date.getDate();
  const year = date.getFullYear();
  return `${month} ${day}, ${year}`;
}

/**
 * Build unique sorted source list from listings.
 */
function sourceSummary(listings) {
  const sources = [...new Set(listings.map(l => l.source))];
  return sources.join(', ');
}

/**
 * Given an array of listing objects and a Date, produce the full
 * ## Live Inventory section markdown string.
 *
 * @param {Array<{year: number, trim: string, price: number|null, miles: number|null, dealer: string, source: string, link: string, daysOnLot?: number|null, priceDropTotal?: number|null}>} listings
 * @param {Date} date
 * @returns {string}
 */
export function formatInventory(listings, date) {
  const dateStr = formatDate(date);
  const header = `## Live Inventory (Bend 200mi, ${dateStr})`;

  if (listings.length === 0) {
    return `${header}\n\nNo listings found within 200mi of Bend.\n`;
  }

  // Check if any listing has price history data
  const hasPriceHistory = listings.some(l => l.daysOnLot != null || l.priceDropTotal != null);

  let tableHeader, tableSep;
  if (hasPriceHistory) {
    tableHeader = '| # | Year | Trim | Price | Miles | Days | Drop | Dealer | Source | Link |';
    tableSep    = '|---|------|------|-------|-------|------|------|--------|--------|------|';
  } else {
    tableHeader = '| # | Year | Trim | Price | Miles | Dealer | Source | Link |';
    tableSep    = '|---|------|------|-------|-------|--------|--------|------|';
  }

  const rows = listings.map((l, i) => {
    const num = i + 1;
    const link = `[View](${l.link})`;
    
    if (hasPriceHistory) {
      const days = l.daysOnLot != null ? String(l.daysOnLot) : '-';
      const drop = l.priceDropTotal != null && l.priceDropTotal > 0 
        ? `-$${l.priceDropTotal.toLocaleString()}` 
        : '-';
      return `| ${num} | ${l.year} | ${l.trim} | ${formatPrice(l.price)} | ${formatMiles(l.miles)} | ${days} | ${drop} | ${l.dealer} | ${l.source} | ${link} |`;
    } else {
      return `| ${num} | ${l.year} | ${l.trim} | ${formatPrice(l.price)} | ${formatMiles(l.miles)} | ${l.dealer} | ${l.source} | ${link} |`;
    }
  });

  // Build summary
  const prices = listings.map(l => l.price).filter(p => p != null);
  let priceRange = 'N/A';
  if (prices.length > 0) {
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    priceRange = `${formatPrice(min)} - ${formatPrice(max)}`;
  }
  const sources = sourceSummary(listings);
  const sourceCount = new Set(listings.map(l => l.source)).size;
  const summary = `**Total listings found:** ${listings.length} across ${sourceCount} source${sourceCount !== 1 ? 's' : ''} | **Price range:** ${priceRange} | Sources: ${sources}`;

  const parts = [
    header,
    '',
    tableHeader,
    tableSep,
    ...rows,
    '',
    summary,
    '',
  ];

  // Add detailed price history section if any listings have it
  const listingsWithHistory = listings.filter(l => l.priceHistory && l.priceHistory.length > 0);
  if (listingsWithHistory.length > 0) {
    parts.push('### Price History Details');
    parts.push('');
    
    for (let i = 0; i < listingsWithHistory.length; i++) {
      const l = listingsWithHistory[i];
      const idx = listings.indexOf(l) + 1;
      const title = l.title || `${l.year} ${l.trim}`;
      const dealer = l.dealer || 'Unknown Dealer';
      
      parts.push(`**#${idx}: ${title} @ ${dealer}** (${l.daysOnLot || '?'} days on lot, -$${(l.priceDropTotal || 0).toLocaleString()} total)`);
      parts.push('');
      parts.push('| Date | Change | Price |');
      parts.push('|------|--------|-------|');
      
      for (const h of l.priceHistory) {
        const changeText = h.change || '-';
        parts.push(`| ${h.date} | ${changeText} | $${h.price.toLocaleString()} |`);
      }
      parts.push('');
    }
  }

  return parts.join('\n');
}

/**
 * Replace everything from ## Live Inventory through the end of that section
 * (up to the next ## heading or EOF) with a new inventory section.
 *
 * @param {string} markdownContent - Full markdown file content
 * @param {string} newInventorySection - New inventory section (including ## heading)
 * @returns {string}
 */
export function replaceInventory(markdownContent, newInventorySection) {
  const lines = markdownContent.split('\n');

  // Find ## Live Inventory
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^## Live Inventory/.test(lines[i])) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    // No existing inventory section, append at end
    const trimmed = markdownContent.replace(/\n+$/, '');
    return trimmed + '\n\n' + newInventorySection;
  }

  // Find end of inventory section
  let endIdx = lines.length;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  const before = lines.slice(0, headerIdx);
  const after = lines.slice(endIdx);

  // Ensure newInventorySection ends with a newline before the next section
  const inventoryTrimmed = newInventorySection.replace(/\n+$/, '');

  const parts = [...before, inventoryTrimmed];
  if (after.length > 0) {
    parts.push('');
    parts.push(...after);
  } else {
    parts.push('');
  }

  return parts.join('\n');
}
