import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { searchCarscom } from '../lib/sources/carscom.mjs';
import { searchCarmax } from '../lib/sources/carmax.mjs';
import { searchCarvana } from '../lib/sources/carvana.mjs';

function createMockPage(evaluateValues = []) {
  const queue = [...evaluateValues];
  return {
    async goto() {},
    async waitForSelector() {},
    async evaluate() {
      if (queue.length === 0) {
        throw new Error('No mocked evaluate value available');
      }
      return queue.shift();
    },
  };
}

describe('source extractors (offline)', () => {
  const filters = {
    body_style: ['suv'],
    drivetrain: 'AWD',
    price_max: 35000,
    mileage_max: 60000,
    radius_miles: 100,
    zip: '98101',
    year_min: 2020,
  };

  it('extracts listings from Cars.com page text', async () => {
    const page = createMockPage([
      'sample page text',
      [
        {
          href: '/vehicledetail/abc123/',
          fullText: [
            'Used 2023 Toyota RAV4 Hybrid XLE',
            '$31,995',
            '24,321 mi.',
            'Great Deal',
            'Northwest Auto Mall',
          ].join('\n'),
        },
      ],
    ]);

    const listings = await searchCarscom(page, filters);
    assert.equal(listings.length, 1);
    assert.equal(listings[0].year, 2023);
    assert.equal(listings[0].price, 31995);
    assert.equal(listings[0].miles, 24321);
    assert.equal(listings[0].source, 'Cars.com');
    assert.equal(listings[0].dealer, 'Northwest Auto Mall');
  });

  it('extracts listings from CarMax cards', async () => {
    const page = createMockPage([
      [
        {
          title: '2022 Toyota RAV4 Hybrid XLE',
          href: '/car/123',
          fullText: '$29,998*\n31K mi\nCarMax Seattle, WA',
        },
      ],
    ]);

    const listings = await searchCarmax(page, filters);
    assert.equal(listings.length, 1);
    assert.equal(listings[0].year, 2022);
    assert.equal(listings[0].price, 29998);
    assert.equal(listings[0].miles, 31000);
    assert.equal(listings[0].source, 'CarMax');
  });

  it('extracts listings from Carvana links', async () => {
    const page = createMockPage([
      [
        {
          href: '/vehicle/123?refSource=srp',
          fullText: [
            '2021 Kia Niro EV',
            'EX Premium',
            '$24,500',
            '29k miles',
          ].join('\n'),
        },
      ],
    ]);

    const listings = await searchCarvana(page, filters);
    assert.equal(listings.length, 1);
    assert.equal(listings[0].year, 2021);
    assert.equal(listings[0].price, 24500);
    assert.equal(listings[0].miles, 29000);
    assert.equal(listings[0].source, 'Carvana');
    assert.equal(listings[0].dealer, 'Carvana');
  });
});
