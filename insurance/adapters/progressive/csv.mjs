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
  const lines = csvText.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) {
    return [];
  }

  const header = lines[0].split(',').map((value) => value.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',');
    const row = {};
    for (let i = 0; i < header.length; i += 1) {
      row[header[i]] = values[i] ?? '';
    }
    return row;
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
