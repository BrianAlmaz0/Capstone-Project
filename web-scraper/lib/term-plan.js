// Pure helpers that decide which terms a refresh should scrape and keep.

// Terms run in this order within a calendar year.
export const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];

const LABEL_PATTERN = /^(\d{4}) (Winter|Spring|Summer|Fall) Term$/;

// '2026 Fall Term' -> { year: 2026, season: 'Fall', order: 8107 }, or null if not a term label.
export function parseTerm(label) {
  const match = typeof label === 'string' ? LABEL_PATTERN.exec(label.trim()) : null;
  if (!match) return null;
  const year = Number(match[1]);
  return { year, season: match[2], order: year * SEASONS.length + SEASONS.indexOf(match[2]) };
}

export function formatTerm({ year, season }) {
  return `${year} ${season} Term`;
}

// Negative when a comes before b. Labels that do not parse sort first, by text.
export function compareTerms(a, b) {
  const left = parseTerm(a);
  const right = parseTerm(b);
  if (left && right) return left.order - right.order;
  if (left) return 1;
  if (right) return -1;
  return String(a).localeCompare(String(b));
}

// The term after this one. The year convention lives here: Fall YYYY is followed by
// Winter YYYY+1. Change this one function if CUNY labels winter terms differently.
export function nextTerm(label) {
  const term = parseTerm(label);
  if (!term) throw new Error(`Not a term label: ${label}`);
  const index = SEASONS.indexOf(term.season);
  if (index === SEASONS.length - 1) return formatTerm({ year: term.year + 1, season: SEASONS[0] });
  return formatTerm({ year: term.year, season: SEASONS[index + 1] });
}

// summaryTerms: [{ term, endDate }] from scrape-summary.json
// availableLabels: the term names CUNY lists right now
// today: 'YYYY-MM-DD'
// Returns the terms to scrape and the terms to remove from the data.
export function planRefresh({ summaryTerms, availableLabels, today }) {
  const known = [...summaryTerms].sort((a, b) => compareTerms(a.term, b.term));
  const available = new Set(availableLabels);
  const active = known.filter((item) => item.endDate >= today);
  const ended = known.filter((item) => item.endDate < today);

  // Terms that have not ended are scraped again, if CUNY still lists them.
  const scrape = active.map((item) => item.term).filter((label) => available.has(label));

  // New terms: the earliest listed term after the latest known one (normally nextTerm, but
  // CUNY may skip Winter), and any listed term that falls between two known terms.
  const latest = known.at(-1);
  if (latest) {
    const unknown = [...available]
      .filter((label) => parseTerm(label) && !known.some((item) => item.term === label))
      .sort(compareTerms);
    const after = unknown.filter((label) => compareTerms(label, latest.term) > 0);
    const between = unknown.filter(
      (label) => compareTerms(label, known[0].term) > 0 && compareTerms(label, latest.term) < 0,
    );
    for (const label of [...between, ...after.slice(0, 1)]) scrape.push(label);
  } else {
    // First run: start from the newest term CUNY lists.
    const newest = [...available].filter((label) => parseTerm(label))
      .sort(compareTerms).at(-1);
    if (newest) scrape.push(newest);
  }
  scrape.sort(compareTerms);

  // Ended terms are dropped, but the data is never left empty.
  const drop = ended.map((item) => item.term);
  if (active.length === 0 && !scrape.some((label) => !known.some((i) => i.term === label))
    && ended.length > 0) {
    drop.pop();
  }
  return { scrape, drop };
}
