import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSearchHours } from '../routes/availability.js';

test('search hours include 7:00 AM through 10:59 PM', () => {
  validateSearchHours('07:00');
  validateSearchHours('22:59');
  assert.throws(() => validateSearchHours('06:59'), { code: 'OUTSIDE_SEARCH_HOURS' });
  assert.throws(() => validateSearchHours('23:00'), { code: 'OUTSIDE_SEARCH_HOURS' });
});
