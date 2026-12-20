import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseDecodeVinPayload, parseRecallsPayload } from '../lib/nhtsa.mjs';

describe('nhtsa parser', () => {
  it('parses vPIC decode payload offline', () => {
    const payload = {
      Results: [
        {
          VIN: '1HGCM82633A004352',
          Make: 'HONDA',
          Model: 'Accord',
          ModelYear: '2022',
          Trim: 'Sport',
          BodyClass: 'Sedan',
          DriveType: 'FWD',
          EngineCylinders: '4',
          FuelTypePrimary: 'Gasoline',
          Manufacturer: 'Honda',
          ErrorCode: '0',
          ErrorText: '0 - VIN decoded cleanly',
        },
      ],
    };

    const decoded = parseDecodeVinPayload(payload);
    assert.equal(decoded.vin, '1HGCM82633A004352');
    assert.equal(decoded.make, 'HONDA');
    assert.equal(decoded.model, 'Accord');
    assert.equal(decoded.modelYear, 2022);
    assert.equal(decoded.engineCylinders, 4);
    assert.equal(decoded.errorCode, '0');
  });

  it('parses recalls payload offline', () => {
    const payload = {
      results: [
        {
          NHTSACampaignNumber: '24V123000',
          ReportReceivedDate: '2024-06-11',
          Component: 'AIR BAGS',
          Summary: 'Air bag may fail.',
          Conequence: 'Increased risk of injury.',
          Remedy: 'Dealer will replace module.',
          Manufacturer: 'Example Motors',
          ModelYear: '2022',
          Make: 'Example',
          Model: 'Model S',
        },
      ],
    };

    const recalls = parseRecallsPayload(payload);
    assert.equal(recalls.count, 1);
    assert.equal(recalls.recalls[0].nhtsaId, '24V123000');
    assert.equal(recalls.recalls[0].modelYear, 2022);
  });
});
