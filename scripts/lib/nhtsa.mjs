const VPIC_BASE = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended';
const RECALLS_BASE = 'https://api.nhtsa.gov/recalls/recallsByVehicle';

function nonEmpty(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed.length === 0 ? null : trimmed;
}

function toNumberOrNull(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeResultsArray(payload) {
  if (!payload || !Array.isArray(payload.Results) || payload.Results.length === 0) {
    throw new Error('Invalid vPIC payload: expected Results[0]');
  }
  return payload.Results[0];
}

export function parseDecodeVinPayload(payload) {
  const row = normalizeResultsArray(payload);
  return {
    vin: nonEmpty(row.VIN),
    make: nonEmpty(row.Make),
    model: nonEmpty(row.Model),
    modelYear: toNumberOrNull(row.ModelYear),
    trim: nonEmpty(row.Trim),
    series: nonEmpty(row.Series),
    bodyClass: nonEmpty(row.BodyClass),
    driveType: nonEmpty(row.DriveType),
    engineCylinders: toNumberOrNull(row.EngineCylinders),
    fuelTypePrimary: nonEmpty(row.FuelTypePrimary),
    electrificationLevel: nonEmpty(row.ElectrificationLevel),
    plantCountry: nonEmpty(row.PlantCountry),
    plantState: nonEmpty(row.PlantState),
    manufacturer: nonEmpty(row.Manufacturer),
    errorCode: nonEmpty(row.ErrorCode),
    errorText: nonEmpty(row.ErrorText),
  };
}

export function parseRecallsPayload(payload) {
  const rawResults = Array.isArray(payload?.results) ? payload.results : [];
  const recalls = rawResults.map((item) => ({
    nhtsaId: nonEmpty(item.NHTSACampaignNumber),
    reportReceivedDate: nonEmpty(item.ReportReceivedDate),
    component: nonEmpty(item.Component),
    summary: nonEmpty(item.Summary),
    consequence: nonEmpty(item.Conequence),
    remedy: nonEmpty(item.Remedy),
    manufacturer: nonEmpty(item.Manufacturer),
    modelYear: toNumberOrNull(item.ModelYear),
    make: nonEmpty(item.Make),
    model: nonEmpty(item.Model),
  }));

  return {
    count: recalls.length,
    recalls,
  };
}

function validateVin(vin) {
  const normalized = String(vin ?? '').trim().toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{11,17}$/.test(normalized)) {
    throw new Error('VIN must be 11-17 characters, excluding I, O, and Q');
  }
  return normalized;
}

export async function decodeVin(vin, options = {}) {
  const normalizedVin = validateVin(vin);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available in this runtime');
  }

  const url = `${VPIC_BASE}/${encodeURIComponent(normalizedVin)}?format=json`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`vPIC request failed: ${response.status}`);
  }

  const payload = await response.json();
  return parseDecodeVinPayload(payload);
}

export async function fetchRecallsByVehicle({ make, model, modelYear }, options = {}) {
  const cleanMake = nonEmpty(make);
  const cleanModel = nonEmpty(model);
  const cleanYear = toNumberOrNull(modelYear);
  if (!cleanMake || !cleanModel || !cleanYear) {
    throw new Error('make, model, and modelYear are required for recall lookups');
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available in this runtime');
  }

  const query = new URLSearchParams({
    make: cleanMake,
    model: cleanModel,
    modelYear: String(cleanYear),
  });

  const url = `${RECALLS_BASE}?${query.toString()}`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`NHTSA recalls request failed: ${response.status}`);
  }

  const payload = await response.json();
  return parseRecallsPayload(payload);
}
