import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getEnabledSources, getFilters, getFiltersWithOverrides } from '../lib/config.mjs';

describe('config', () => {
  it('includes required filter keys', () => {
    const filters = getFilters();
    const required = [
      'drivetrain',
      'mpg_min',
      'body_style',
      'price_max',
      'mileage_max',
      'radius_miles',
      'zip',
      'year_min',
    ];

    for (const key of required) {
      assert.notEqual(filters[key], undefined, `missing filter key ${key}`);
      assert.notEqual(filters[key], null, `missing filter key ${key}`);
    }
  });

  it('keeps Facebook disabled by default', () => {
    const enabled = getEnabledSources();
    assert.ok(!enabled.includes('facebook'));
    assert.ok(enabled.includes('cars.com'));
    assert.ok(enabled.includes('dealers'));
  });

  it('applies CLI overrides', () => {
    const overridden = getFiltersWithOverrides({
      price: '35000',
      year: '2021',
      body: ['sedan'],
      awd: false,
    });

    assert.equal(overridden.price_max, 35000);
    assert.equal(overridden.year_min, 2021);
    assert.deepEqual(overridden.body_style, ['sedan']);
    assert.equal(overridden.drivetrain, null);
  });
});
