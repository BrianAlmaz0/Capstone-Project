import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareTerms, formatTerm, nextTerm, parseTerm, planRefresh,
} from '../lib/term-plan.js';

test('parses and formats term labels', () => {
  assert.deepEqual(
    { ...parseTerm('2026 Fall Term') },
    { year: 2026, season: 'Fall', order: 2026 * 4 + 3 },
  );
  assert.equal(formatTerm({ year: 2027, season: 'Winter' }), '2027 Winter Term');
  for (const bad of ['', 'Fall 2026', '2026 Autumn Term', '2026 fall term', null, undefined, 5]) {
    assert.equal(parseTerm(bad), null, String(bad));
  }
});

test('terms run Winter, Spring, Summer, Fall, then roll into the next year', () => {
  assert.equal(nextTerm('2027 Winter Term'), '2027 Spring Term');
  assert.equal(nextTerm('2027 Spring Term'), '2027 Summer Term');
  assert.equal(nextTerm('2027 Summer Term'), '2027 Fall Term');
  assert.equal(nextTerm('2026 Fall Term'), '2027 Winter Term');
  assert.equal(nextTerm('2099 Fall Term'), '2100 Winter Term');
  assert.throws(() => nextTerm('Fall'), /Not a term label/);
});

test('compares terms by calendar order, not by text', () => {
  const sorted = ['2027 Spring Term', '2026 Fall Term', '2027 Summer Term', '2027 Winter Term']
    .sort(compareTerms);
  assert.deepEqual(sorted, [
    '2026 Fall Term', '2027 Winter Term', '2027 Spring Term', '2027 Summer Term',
  ]);
  assert.ok(compareTerms('2026 Fall Term', '2027 Winter Term') < 0);
  assert.equal(compareTerms('2026 Fall Term', '2026 Fall Term'), 0);
  assert.ok(compareTerms('2026 Summer Term', '2026 Spring Term') > 0);
});

const FALL = { term: '2026 Fall Term', endDate: '2026-12-21' };
const WINTER = { term: '2027 Winter Term', endDate: '2027-01-25' };
const SPRING = { term: '2027 Spring Term', endDate: '2027-05-24' };

test('mid-Fall with Winter not listed: only Fall is scraped', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL], availableLabels: ['2026 Fall Term'], today: '2026-11-22',
    }),
    { scrape: ['2026 Fall Term'], drop: [] },
  );
});

test('mid-Fall with Winter listed: Fall is refreshed and Winter is added', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL],
      availableLabels: ['2027 Winter Term', '2026 Fall Term'],
      today: '2026-11-22',
    }),
    { scrape: ['2026 Fall Term', '2027 Winter Term'], drop: [] },
  );
});

test('when CUNY skips Winter, the next listed term after the latest known is added', () => {
  // This is what CUNY listed in practice: Fall 2026, Spring 2027, Summer 2027.
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL],
      availableLabels: ['2027 Summer Term', '2027 Spring Term', '2026 Fall Term'],
      today: '2026-11-22',
    }),
    { scrape: ['2026 Fall Term', '2027 Spring Term'], drop: [] },
  );
});

test('a term that appears between two known terms is added', () => {
  const plan = planRefresh({
    summaryTerms: [FALL, SPRING],
    availableLabels: ['2026 Fall Term', '2027 Winter Term', '2027 Spring Term'],
    today: '2026-12-01',
  });
  assert.deepEqual(plan, {
    scrape: ['2026 Fall Term', '2027 Winter Term', '2027 Spring Term'],
    drop: [],
  });
});

test('between Fall and Winter: Fall is dropped and Winter is added', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL],
      availableLabels: ['2027 Winter Term', '2026 Fall Term'],
      today: '2026-12-25',
    }),
    { scrape: ['2027 Winter Term'], drop: ['2026 Fall Term'] },
  );
});

test('between Fall and Winter with Winter already known', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL, WINTER],
      availableLabels: ['2027 Winter Term', '2026 Fall Term'],
      today: '2026-12-25',
    }),
    { scrape: ['2027 Winter Term'], drop: ['2026 Fall Term'] },
  );
});

test('during Winter with Spring listed: Winter refreshed, Spring added', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [WINTER],
      availableLabels: ['2027 Spring Term', '2027 Winter Term'],
      today: '2027-01-10',
    }),
    { scrape: ['2027 Winter Term', '2027 Spring Term'], drop: [] },
  );
});

test('the last day of a term still counts as not ended', () => {
  const plan = planRefresh({
    summaryTerms: [FALL], availableLabels: ['2026 Fall Term'], today: '2026-12-21',
  });
  assert.deepEqual(plan, { scrape: ['2026 Fall Term'], drop: [] });
  const next = planRefresh({
    summaryTerms: [FALL], availableLabels: ['2026 Fall Term'], today: '2026-12-22',
  });
  // Ended and nothing new to replace it: kept, not dropped, and not scraped again.
  assert.deepEqual(next, { scrape: [], drop: [] });
});

test('after everything ended with nothing new listed, the latest ended term is kept', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [FALL, WINTER],
      availableLabels: ['2026 Fall Term', '2027 Winter Term'],
      today: '2027-02-01',
    }),
    { scrape: [], drop: ['2026 Fall Term'] },
  );
});

test('a term CUNY no longer lists is neither scraped nor dropped while it is running', () => {
  assert.deepEqual(
    planRefresh({ summaryTerms: [FALL], availableLabels: [], today: '2026-10-01' }),
    { scrape: [], drop: [] },
  );
});

test('a plan across a whole year of todays never empties the data', () => {
  let summaryTerms = [FALL];
  const listed = {
    before: ['2026 Fall Term'],
    after: ['2026 Fall Term', '2027 Winter Term', '2027 Spring Term', '2027 Summer Term'],
  };
  const ends = {
    '2026 Fall Term': '2026-12-21', '2027 Winter Term': '2027-01-25',
    '2027 Spring Term': '2027-05-24', '2027 Summer Term': '2027-07-01',
  };
  for (const today of ['2026-10-04', '2026-11-22', '2026-12-25', '2027-01-10', '2027-02-14',
    '2027-05-30', '2027-07-15', '2027-09-01']) {
    const availableLabels = today < '2026-11-01' ? listed.before : listed.after;
    const plan = planRefresh({ summaryTerms, availableLabels, today });
    const kept = summaryTerms.filter((item) => !plan.drop.includes(item.term));
    const added = plan.scrape.filter((label) => !summaryTerms.some((item) => item.term === label));
    summaryTerms = [...kept, ...added.map((term) => ({ term, endDate: ends[term] }))];
    assert.ok(summaryTerms.length > 0, today);
  }
});

test('on a first run, the newest listed term is scraped', () => {
  assert.deepEqual(
    planRefresh({
      summaryTerms: [],
      availableLabels: ['2026 Fall Term', '2027 Spring Term', 'Odd Label'],
      today: '2026-11-22',
    }),
    { scrape: ['2027 Spring Term'], drop: [] },
  );
});
