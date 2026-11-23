import { chromium } from 'playwright';
import * as cheerio from 'cheerio';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildingFor, mergeRefresh } from '../lib/schedule-merge.js';
import { newYorkToday } from '../lib/schedule-model.js';
import { planRefresh } from '../lib/term-plan.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const RECORDINGS_DIR = path.join(ROOT_DIR, 'recordings');
const SCHEDULE_FILE = path.join(DATA_DIR, 'hunter-all-subjects-schedule.json');
const PARTIAL_FILE = path.join(DATA_DIR, 'hunter-all-subjects-schedule.partial.json');
const INVENTORY_FILE = path.join(DATA_DIR, 'hunter-room-inventory.json');
const SUMMARY_FILE = path.join(DATA_DIR, 'scrape-summary.json');
const LAST_RUN_FILE = path.join(DATA_DIR, 'scrape-last-run.json');
const START_URL = 'https://globalsearch.cuny.edu/CFGlobalSearchTool/search.jsp';
const DEFAULT_TERM = '2026 Fall Term';

// Set in main() from the command line.
let recording = false;
let subjectLimit = null;
let betweenSubjectsMs = 600;

// Modes:
//   --list-terms   print the terms CUNY lists, write nothing
//   --refresh      scrape the terms planRefresh chooses and merge them into data/
//   --term X       scrape one term and merge it into data/ (also CUNY_TERM, or the default)
async function main() {
  const args = parseArguments(process.argv.slice(2));
  recording = args.record;
  subjectLimit = args.limit;
  betweenSubjectsMs = recording ? 1200 : 600;
  if (args.refresh && (args.term || process.env.CUNY_TERM)) {
    throw new Error('--refresh cannot be combined with --term or CUNY_TERM');
  }

  if (!args.listTerms) mkdirSync(DATA_DIR, { recursive: true });
  if (recording) mkdirSync(RECORDINGS_DIR, { recursive: true });

  const browser = await chromium.launch({
    headless: !args.headed,
    slowMo: recording ? 250 : 0,
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: recording
      ? { dir: RECORDINGS_DIR, size: { width: 1280, height: 720 } }
      : undefined,
  });
  const page = await context.newPage();
  const video = page.video();
  page.setDefaultTimeout(30_000);

  const results = [];
  let existing = null;
  let plan = { scrape: [], drop: [] };
  let fatalError = null;

  try {
    if (args.listTerms) {
      const labels = await readTermLabels(page);
      console.log(labels.join('\n'));
      return;
    }

    existing = readExistingData();
    if (args.refresh) {
      const labels = await readTermLabels(page);
      console.log(`CUNY lists ${labels.length} term(s): ${labels.join(', ')}`);
      plan = planRefresh({
        summaryTerms: existing.summary?.terms || [],
        availableLabels: labels,
        today: newYorkToday(),
      });
    } else {
      plan = { scrape: [args.term || process.env.CUNY_TERM || DEFAULT_TERM], drop: [] };
    }
    console.log(`Scraping: ${plan.scrape.join(', ') || '(nothing)'}`);
    console.log(`Dropping: ${plan.drop.join(', ') || '(nothing)'}`);

    for (const term of plan.scrape) {
      const result = await scrapeTerm(page, term);
      results.push(result);
      if (result.fatalError) break;
    }
  } catch (error) {
    fatalError = error;
    console.error(`\nFatal scraper error: ${error.message}`);
  } finally {
    let videoPath = null;
    try {
      await context.close();
      if (video && !args.listTerms) {
        const generatedPath = await video.path();
        const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
        videoPath = path.join(RECORDINGS_DIR, `cuny-scrape-${stamp}.webm`);
        renameSync(generatedPath, videoPath);
      }
    } finally {
      await browser.close();
    }
    if (videoPath) console.log(`Recording:           ${videoPath}`);
  }

  if (args.listTerms) {
    if (fatalError) process.exitCode = 1;
    return;
  }
  finish({ existing, plan, results, fatalError, partialRun: Boolean(subjectLimit) });
}

// Merges the results into data/ and reports. A term that did not finish cleanly keeps its
// previous data, and the exit code is non-zero.
function finish({ existing, plan, results, fatalError, partialRun }) {
  const unfinished = plan.scrape.filter((term) => !results.some((item) => item.term === term));
  const merged = mergeRefresh({ existing, scraped: results, drop: plan.drop });
  const failures = [
    ...merged.failures,
    ...unfinished.map((term) => ({ term, reason: 'not attempted after an earlier failure' })),
  ];

  const canWrite = !partialRun && !fatalError && merged.sections.length > 0
    && merged.report.added.length + merged.report.updated.length + merged.report.dropped.length > 0;
  if (canWrite) {
    writeJsonAtomic(SCHEDULE_FILE, merged.sections);
    writeJsonAtomic(INVENTORY_FILE, merged.rooms);
    writeJsonAtomic(SUMMARY_FILE, merged.summary);
    if (existsSync(PARTIAL_FILE)) unlinkSync(PARTIAL_FILE);
  }
  if (!canWrite || failures.length) {
    writeJson(LAST_RUN_FILE, {
      finishedAt: new Date().toISOString(),
      wroteData: canWrite,
      fatalError: fatalError?.message || null,
      failures,
      results: results.map(({ sections, ...rest }) => ({ ...rest, sections: sections.length })),
    });
  }

  console.log('\n----------------------------------------');
  for (const result of results) {
    console.log(
      `${result.term}: ${result.sections.length} sections, `
      + `${result.totalSubjectsSuccessful}/${result.totalSubjectsAttempted} subjects, `
      + `complete ${result.complete}`,
    );
  }
  console.log(`Added: ${merged.report.added.join(', ') || 'none'}`);
  console.log(`Updated: ${merged.report.updated.join(', ') || 'none'}`);
  console.log(`Dropped: ${merged.report.dropped.join(', ') || 'none'}`);
  for (const failure of failures) {
    console.log(`FAILED ${failure.term}: ${failure.reason} (previous data kept)`);
  }
  console.log(`Total sections: ${merged.sections.length}, rooms: ${merged.rooms.length}`);
  console.log(`Data written:   ${canWrite}`);
  if (partialRun) console.log('A --limit run never writes data.');
  console.log('----------------------------------------\n');

  if (failures.length || fatalError || partialRun) process.exitCode = 1;
}

function readExistingData() {
  const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  const summary = read(SUMMARY_FILE);
  return {
    sections: read(SCHEDULE_FILE) || [],
    rooms: read(INVENTORY_FILE) || [],
    summary: summary?.terms ? summary : null,
  };
}

// Opens Global Search, selects Hunter, and returns the term dropdown's labels.
async function readTermLabels(page) {
  await page.goto(START_URL, { waitUntil: 'domcontentloaded' });
  await waitForPage(page);
  await assertSearchAvailable(page);
  await selectHunterCollege(page);
  const select = page.locator('select[name="term_value"], select#t_pd').first();
  if ((await select.count()) === 0) throw new Error('Term dropdown was not found');
  const labels = await select.locator('option').evaluateAll((options) =>
    options.filter((item) => item.value && item.value.trim()).map((item) => item.text.trim()),
  );
  if (!labels.length) throw new Error('CUNY did not list an available term');
  return labels;
}

// Scrapes every Hunter subject for one term. Never writes the data files.
async function scrapeTerm(page, termLabel) {
  const schedules = [];
  const failedSubjects = [];
  let attempted = 0;
  let successful = 0;
  let availableSubjectCount = 0;
  let resolvedTerm = termLabel;
  let fatalError = null;

  try {
    console.log(`\n[${termLabel}] [1/6] Opening CUNY Global Search`);
    await page.goto(START_URL, { waitUntil: 'domcontentloaded' });
    await waitForPage(page);
    await assertSearchAvailable(page);
    await caption(page, '1. Open CUNY Global Search');

    console.log('[2/6] Selecting Hunter College');
    await caption(page, '2. Select Hunter College');
    await selectHunterCollege(page);
    await presentationPause();

    console.log('[3/6] Selecting term');
    resolvedTerm = await selectTerm(page, termLabel);
    await caption(page, `3. Select ${resolvedTerm}`);
    await presentationPause();

    console.log('[4/6] Opening the search criteria page');
    await caption(page, '4. Continue to course search criteria');
    await clickSubmitButton(page, /Next/i);
    await waitForPage(page);

    const subjectResult = await getSubjectOptions(page);
    const allSubjects = subjectResult.options;
    const subjectSelectName = subjectResult.selectName;
    availableSubjectCount = allSubjects.length;
    const subjects = subjectLimit ? allSubjects.slice(0, subjectLimit) : allSubjects;

    console.log(`[5/6] Found ${allSubjects.length} subjects; scraping ${subjects.length}`);
    await caption(
      page,
      `5. Search ${subjects.length} Hunter subject${subjects.length === 1 ? '' : 's'}`,
    );
    await selectInstructionMode(page);
    await presentationPause();

    for (let index = 0; index < subjects.length; index += 1) {
      const subject = subjects[index];
      attempted += 1;
      console.log(`\n[Subject ${index + 1}/${subjects.length}] ${subject.label} (${subject.value})`);

      try {
        const select = page.locator(`select[name="${subjectSelectName}"]`);
        if ((await select.count()) === 0) {
          throw new Error(`Subject select named ${subjectSelectName} was not found`);
        }

        await caption(page, `Searching ${subject.label} (${index + 1} of ${subjects.length})`);
        await select.selectOption({ value: subject.value });
        await selectInstructionMode(page);
        await presentationPause(500);
        await clickSubmitButton(page, /Search/i);
        await waitForPage(page, 60_000);

        const sections = parseSchedule(await page.content(), subject);
        schedules.push(...sections);
        successful += 1;
        if (!subjectLimit) writeJson(PARTIAL_FILE, schedules);
        console.log(`  found ${sections.length} usable physical sections`);

        await caption(
          page,
          `${subject.label}: ${sections.length} physical sections found`,
        );
        await presentationPause(700);

        if (index < subjects.length - 1) {
          await returnToCriteria(page, subjectSelectName, resolvedTerm);
          await delay(betweenSubjectsMs);
        }
      } catch (error) {
        console.error(`  failed: ${error.message}`);
        failedSubjects.push({
          value: subject.value,
          label: subject.label,
          error: error.message,
        });

        try {
          await returnToCriteria(page, subjectSelectName, resolvedTerm);
          await delay(betweenSubjectsMs);
        } catch (recoveryError) {
          console.error(`  recovery failed: ${recoveryError.message}`);
          break;
        }
      }
    }

    await caption(
      page,
      `6. Complete: ${schedules.length} sections collected`,
    );
    await presentationPause(1500);
  } catch (error) {
    fatalError = error;
    console.error(`\nFatal scraper error: ${error.message}`);
  }

  const complete = !fatalError
    && failedSubjects.length === 0
    && attempted > 0
    && successful === attempted
    && !subjectLimit;
  return {
    term: resolvedTerm,
    requestedTerm: termLabel,
    sections: schedules,
    scrapedAt: new Date().toISOString(),
    complete,
    failedSubjects,
    totalSubjectsAttempted: attempted,
    totalSubjectsSuccessful: successful,
    availableSubjects: availableSubjectCount,
    fatalError: fatalError?.message || null,
  };
}

async function returnToCriteria(page, subjectSelectName, selectedTerm) {
  const onCriteriaPage = async () =>
    (await page.locator(`select[name="${subjectSelectName}"]`).count()) > 0;

  if (await onCriteriaPage()) return;

  try {
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await waitForPage(page);
    if (await onCriteriaPage()) return;
  } catch {
    // Fall back to replaying the first page when browser history is unavailable.
  }

  await page.goto(START_URL, { waitUntil: 'domcontentloaded' });
  await waitForPage(page);
  await selectHunterCollege(page);
  await selectTerm(page, selectedTerm);
  await clickSubmitButton(page, /Next/i);
  await waitForPage(page);

  if (!(await onCriteriaPage())) {
    throw new Error('Could not return to the CUNY search criteria page');
  }
}

export async function selectHunterCollege(page) {
  const checkbox = page
    .locator('input#HTR01, input[name="inst_selection"][value="HTR01"]')
    .first();
  if ((await checkbox.count()) === 0) {
    throw new Error('Hunter College checkbox was not found');
  }
  await checkCheckboxThroughLabel(page, checkbox, 'Hunter College');
}

async function assertSearchAvailable(page) {
  const bodyText = await page.locator('body').innerText();
  if (/system is currently unavailable/i.test(bodyText)) {
    throw new Error(
      'CUNY Global Search is currently showing its maintenance/unavailable page; retry later',
    );
  }
}

async function selectTerm(page, term) {
  const select = page.locator('select[name="term_value"], select#t_pd').first();
  if ((await select.count()) === 0) throw new Error('Term dropdown was not found');
  await select.selectOption({ label: term });
  return (await select.locator('option:checked').textContent()).trim();
}

async function getSubjectOptions(page) {
  const select = await findSelectWithOption(page, /Computer Science/i);
  if (!select) throw new Error('Subject dropdown was not found');

  return {
    selectName: await select.getAttribute('name'),
    options: await select.evaluate((element) =>
      [...element.options]
        .filter((option) => option.value && option.value.trim())
        .map((option) => ({
          value: option.value.trim(),
          label: option.text.trim(),
        })),
    ),
  };
}

async function selectInstructionMode(page) {
  const label = page.locator('label:has-text("In Person")').first();
  if ((await label.count()) === 0) return;

  const id = await label.getAttribute('for');
  if (id) {
    const checkbox = page.locator(`input#${id}`);
    if ((await checkbox.count()) > 0) {
      await checkCheckboxThroughLabel(page, checkbox, 'In Person');
      return;
    }
  }
  await label.click();
}

async function checkCheckboxThroughLabel(page, checkbox, labelText) {
  if (await checkbox.isChecked()) return;

  const id = await checkbox.getAttribute('id');
  const label = id
    ? page.locator(`label[for="${id}"]`).first()
    : page.locator(`label:has-text("${labelText}")`).first();

  if ((await label.count()) > 0) {
    try {
      await label.scrollIntoViewIfNeeded();
      await label.click();
    } catch {
      // CUNY occasionally positions its styled form controls outside the viewport.
      // The DOM fallback below still triggers the checkbox's click/change events.
    }
  }

  if (!(await checkbox.isChecked())) {
    await checkbox.evaluate((element) => element.click());
  }

  if (!(await checkbox.isChecked())) {
    throw new Error(`${labelText} checkbox could not be selected`);
  }
}

async function clickSubmitButton(page, labelPattern) {
  const inputs = page.locator('input[type="submit"]');
  for (let index = 0; index < (await inputs.count()); index += 1) {
    const value = (await inputs.nth(index).getAttribute('value')) || '';
    if (labelPattern.test(value)) {
      await inputs.nth(index).click();
      return;
    }
  }

  const buttons = page.locator('button');
  for (let index = 0; index < (await buttons.count()); index += 1) {
    const text = (await buttons.nth(index).textContent()) || '';
    if (labelPattern.test(text.trim())) {
      await buttons.nth(index).click();
      return;
    }
  }
  throw new Error(`No submit button matched ${labelPattern}`);
}

async function findSelectWithOption(page, pattern) {
  const selects = page.locator('select');
  for (let index = 0; index < (await selects.count()); index += 1) {
    const select = selects.nth(index);
    const options = await select.locator('option').allTextContents();
    if (options.some((text) => pattern.test(text))) return select;
  }
  return null;
}

export function parseSchedule(html, subject) {
  const $ = cheerio.load(html);
  const sections = [];

  $('table.classinfo').each((_, table) => {
    const element = $(table);
    const lines = (label) => {
      const cell = element.find(`td[data-label="${label}"]`);
      if (!cell.length) return [];
      return (cell
        .html() || '')
        .split(/<br\s*\/?>/i)
        .map((fragment) => cheerio.load(fragment).text().trim())
        .filter(Boolean);
    };
    const first = (...labels) => {
      for (const label of labels) {
        const value = lines(label)[0];
        if (value) return value;
      }
      return null;
    };

    const room = first('Room');
    const daysAndTimes = [...new Set(lines('DaysAndTimes'))];
    const instructionMode = first('Instruction Mode');
    const classNumber = first('Class', 'Class Nbr', 'Class Number')
      || element.find('tbody tr').first().find('td').first().text().trim()
      || null;

    if (!isPhysicalHunterRoom(room)) return;
    if (!daysAndTimes.length || daysAndTimes.every((value) => /\bTBA\b/i.test(value))) return;
    if (/^online/i.test(instructionMode || '')) return;
    if (!classNumber) {
      throw new Error(
        `CUNY result for ${subject.label} is missing its Class column; refusing incomplete data`,
      );
    }

    sections.push({
      subjectCode: subject.value,
      subjectName: subject.label,
      classNumber: classNumber.replace(/\s+/g, ' ').trim(),
      section: first('Section'),
      courseTopic: first('Course Topic'),
      instructionMode,
      instructor: [...new Set(lines('Instructor'))],
      meetingDates: first('Meeting Dates'),
      daysAndTimes,
      room,
    });
  });

  return sections;
}

function isPhysicalHunterRoom(room) {
  if (!room || /\bTBA\b/i.test(room) || /^(Online|Off Campus)/i.test(room)) return false;
  return Boolean(buildingFor(room));
}

async function caption(page, message) {
  if (!recording) return;
  await page.evaluate((text) => {
    let banner = document.querySelector('#capstone-scraper-caption');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'capstone-scraper-caption';
      Object.assign(banner.style, {
        position: 'fixed',
        left: '24px',
        bottom: '24px',
        zIndex: '2147483647',
        maxWidth: '760px',
        padding: '14px 20px',
        borderRadius: '10px',
        background: 'rgba(54, 20, 91, 0.94)',
        color: '#ffffff',
        font: '600 20px/1.35 system-ui, sans-serif',
        boxShadow: '0 5px 24px rgba(0, 0, 0, 0.35)',
      });
      document.body.appendChild(banner);
    }
    banner.textContent = text;
  }, message);
}

async function waitForPage(page, timeout = 30_000) {
  await page.waitForLoadState('domcontentloaded', { timeout });
  await page.waitForLoadState('networkidle', { timeout }).catch(() => {});
}

async function presentationPause(milliseconds = 900) {
  if (recording) await delay(milliseconds);
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

// Writes to a temporary file first, so a crash never leaves a half-written data file.
function writeJsonAtomic(file, value) {
  const temporary = `${file}.tmp`;
  writeJson(temporary, value);
  renameSync(temporary, file);
}

function parseArguments(values) {
  const parsed = {
    term: null, limit: null, record: false, headed: false, refresh: false, listTerms: false,
  };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === '--term') parsed.term = requireValue(values, ++index, '--term');
    else if (value === '--limit') {
      parsed.limit = Number.parseInt(requireValue(values, ++index, '--limit'), 10);
      if (!Number.isInteger(parsed.limit) || parsed.limit < 1) {
        throw new Error('--limit must be a positive integer');
      }
    } else if (value === '--record') parsed.record = true;
    else if (value === '--headed') parsed.headed = true;
    else if (value === '--refresh') parsed.refresh = true;
    else if (value === '--list-terms') parsed.listTerms = true;
    else throw new Error(`Unknown argument: ${value}`);
  }
  return parsed;
}

function requireValue(values, index, option) {
  const value = values[index];
  if (!value || value.startsWith('--')) throw new Error(`${option} requires a value`);
  return value;
}

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
