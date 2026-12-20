import { readFile, writeFile } from 'node:fs/promises';

const CSV_HEADER = [
  'vin',
  'carrier',
  'sourceType',
  'sixMonthPremium',
  'annualPremium',
  'coverageTier',
  'bundledWithRentersOrHome',
  'quotedAt',
  'notes'
];

function escapeCsvValue(value) {
  const stringValue = String(value ?? '');
  if (/[,"\n]/.test(stringValue)) {
    return `"${stringValue.replaceAll('"', '""')}"`;
  }
  return stringValue;
}

export function toCsv(quoteRows) {
  const lines = [CSV_HEADER.join(',')];
  for (const row of quoteRows) {
    lines.push(CSV_HEADER.map((key) => escapeCsvValue(row[key])).join(','));
  }
  return lines.join('\n');
}

export function parseCsv(csvText) {
  if (!csvText) {
    return [];
  }

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let insideQuotes = false;

  for (let index = 0; index < csvText.length; index += 1) {
    const character = csvText[index];

    if (insideQuotes) {
      if (character === '"') {
        const nextCharacter = csvText[index + 1];
        if (nextCharacter === '"') {
          currentField += '"';
          index += 1;
        } else {
          insideQuotes = false;
        }
      } else {
        currentField += character;
      }
      continue;
    }

    if (character === '"') {
      insideQuotes = true;
      continue;
    }

    if (character === ',') {
      currentRow.push(currentField);
      currentField = '';
      continue;
    }

    if (character === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      continue;
    }

    if (character === '\r') {
      continue;
    }

    currentField += character;
  }

  const hasRemainingField = currentField.length > 0;
  const hasRemainingRow = currentRow.length > 0;
  if (hasRemainingField || hasRemainingRow) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  if (rows.length === 0) {
    return [];
  }

  const [headerRow, ...dataRows] = rows;
  const header = headerRow.map((value) => value.trim());
  return dataRows
    .filter((row) => row.some((value) => value !== ''))
    .map((row) => {
      const parsed = {};
      for (let i = 0; i < header.length; i += 1) {
        parsed[header[i]] = row[i] ?? '';
      }
      return parsed;
    });
}

export async function readQuoteCsv(path) {
  const text = await readFile(path, 'utf8');
  return parseCsv(text);
}

export async function writeQuoteCsv(path, quoteRows) {
  const csv = toCsv(quoteRows);
  await writeFile(path, csv, 'utf8');
}
