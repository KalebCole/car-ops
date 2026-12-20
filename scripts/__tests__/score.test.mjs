import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGrade,
  computeLowballTarget,
  scoreListings,
  scoreWrongBrand,
  scoreDaysOnLot,
} from '../lib/score.mjs';

describe('score helpers', () => {
  it('scores off-brand dealer strongly', () => {
    assert.equal(scoreWrongBrand(true), 10);
    assert.equal(scoreWrongBrand(false), 0);
  });

  it('scores longer days on lot higher', () => {
    assert.equal(scoreDaysOnLot(10), 2);
    assert.equal(scoreDaysOnLot(35), 5);
    assert.equal(scoreDaysOnLot(65), 8);
    assert.equal(scoreDaysOnLot(120), 10);
  });

  it('maps score to grade', () => {
    assert.equal(computeGrade(8.5), 'A');
    assert.equal(computeGrade(6.2), 'B');
    assert.equal(computeGrade(4.0), 'C');
    assert.equal(computeGrade(3.9), 'D');
  });

  it('computes lowball target by grade', () => {
    assert.equal(computeLowballTarget(30000, 'A'), 23250);
    assert.equal(computeLowballTarget(30000, 'B'), 24750);
    assert.equal(computeLowballTarget(30000, 'C'), 26250);
    assert.equal(computeLowballTarget(30000, 'D'), 27750);
  });
});

describe('scoreListings', () => {
  it('adds score fields and sorts descending', () => {
    const listings = [
      {
        id: 'strong-deal',
        make: 'Toyota',
        price: 25000,
        miles: 18000,
        wrongBrand: true,
        daysOnLot: 90,
        priceDropCount: 2,
      },
      {
        id: 'weak-deal',
        make: 'Unknown',
        price: 36000,
        miles: 70000,
        wrongBrand: false,
        daysOnLot: 5,
        priceDropCount: 0,
      },
    ];

    const scored = scoreListings(listings);
    assert.equal(scored.length, 2);
    assert.equal(scored[0].id, 'strong-deal');
    assert.equal(scored[0].dealGrade, 'A');
    assert.ok(scored[0].dealScore > scored[1].dealScore);
    assert.ok(typeof scored[0].lowballTarget === 'number');
    assert.ok(scored[0].scoreBreakdown);
  });
});
