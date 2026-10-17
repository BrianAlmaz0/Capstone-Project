import { chromium } from 'playwright';
import * as cheerio from 'cheerio';
import {
  mkdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const args = parseArguments(process.argv.slice(2));
const targetTerm = args.term || process.env.CUNY_TERM || DEFAULT_TERM;
const recording = args.record;
const subjectLimit = args.limit;
const betweenSubjectsMs = recording ? 1200 : 600;

async function scrape() {
  mkdirSync(DATA_DIR, { recursive: true });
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

  const schedules = [];
  const failedSubjects = [];
  let attempted = 0;
  let successful = 0;
  let availableSubjectCount = 0;
  let resolvedTerm = targetTerm;
  let fatalError = null;

  try {
    console.log('\n[1/6] Opening CUNY Global Search');
    await page.goto(START_URL, { waitUntil: 'domcontentloaded' });
    await waitForPage(page);
    await assertSearchAvailable(page);
    await caption(page, '1. Open CUNY Global Search');

    console.log('[2/6] Selecting Hunter College');
    await caption(page, '2. Select Hunter College');
    await selectHunterCollege(page);
    await presentationPause();

    console.log('[3/6] Selecting term');
    resolvedTerm = await selectTerm(page);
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
        writeJson(PARTIAL_FILE, schedules);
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
  } finally {
    const successfulRun =
      !fatalError
      && failedSubjects.length === 0
      && attempted > 0
      && successful === attempted
      && (!subjectLimit || attempted === subjectLimit);
    const complete = successfulRun
      && (!subjectLimit || subjectLimit >= availableSubjectCount);

    if (complete) {
      writeJson(PARTIAL_FILE, schedules);
      renameSync(PARTIAL_FILE, SCHEDULE_FILE);
      writeJson(INVENTORY_FILE, buildRoomInventory(schedules, resolvedTerm));
    }

    const summary = {
      institution: 'Hunter College',
      institutionCode: 'HTR01',
      requestedTerm: targetTerm,
      term: resolvedTerm,
      scrapedAt: new Date().toISOString(),
      availableSubjects: availableSubjectCount,
      subjectLimit: subjectLimit || null,
      totalSubjectsAttempted: attempted,
      totalSubjectsSuccessful: successful,
      totalSectionsParsed: schedules.length,
      totalRooms: buildRoomInventory(schedules, resolvedTerm).length,
      failedSubjects,
      complete,
      fatalError: fatalError?.message || null,
    };
    writeJson(complete ? SUMMARY_FILE : LAST_RUN_FILE, summary);

    let videoPath = null;
    try {
      await context.close();
      if (video) {
        const generatedPath = await video.path();
        const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
        videoPath = path.join(RECORDINGS_DIR, `cuny-scrape-${stamp}.webm`);
        renameSync(generatedPath, videoPath);
      }
    } finally {
      await browser.close();
    }

    console.log('\n----------------------------------------');
    console.log(`Term:                ${resolvedTerm}`);
    console.log(`Subjects successful: ${successful}/${attempted}`);
    console.log(`Physical sections:   ${schedules.length}`);
    console.log(`Unique rooms:        ${summary.totalRooms}`);
    console.log(`Complete:            ${complete}`);
    console.log(`Schedule:            ${complete ? SCHEDULE_FILE : PARTIAL_FILE}`);
    if (complete) console.log(`Room inventory:      ${INVENTORY_FILE}`);
    if (videoPath) console.log(`Recording:           ${videoPath}`);
    console.log('----------------------------------------\n');

    if (!successfulRun) process.exitCode = 1;
  }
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

async function selectTerm(page, overrideTerm = targetTerm) {
  const select = page.locator('select[name="term_value"], select#t_pd').first();
  if ((await select.count()) === 0) throw new Error('Term dropdown was not found');

  if (overrideTerm) {
    await select.selectOption({ label: overrideTerm });
  } else {
    const newest = await select.locator('option').evaluateAll((options) => {
      const option = options.find((item) => item.value && item.value.trim());
      return option ? option.value : null;
    });
    if (!newest) throw new Error('CUNY did not list an available term');
    await select.selectOption(newest);
  }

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

function buildRoomInventory(schedules, term) {
  const rooms = new Map();
  for (const section of schedules) {
    const room = section.room.trim();
    if (rooms.has(room)) continue;
    const building = buildingFor(room);
    if (!building) continue;
    const roomNumber = room.split(/\s+/).at(-1);
    rooms.set(room, {
      room,
      building,
      floor: floorFor(roomNumber, building),
      normalizedRoomName: room
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
      sourceTerm: term,
    });
  }

  return [...rooms.values()].sort(
    (left, right) =>
      left.building.localeCompare(right.building)
      || left.room.localeCompare(right.room, undefined, { numeric: true }),
  );
}

function isPhysicalHunterRoom(room) {
  if (!room || /\bTBA\b/i.test(room) || /^(Online|Off Campus)/i.test(room)) return false;
  return Boolean(buildingFor(room));
}

function buildingFor(room) {
  if (/^North\s+Bldg/i.test(room)) return 'North Building';
  if (/^West\s+Bldg/i.test(room)) return 'West Building';
  if (/^East\s+Bldg/i.test(room)) return 'East Building';
  if (/^ThomHunter/i.test(room)) return 'Thomas Hunter Hall';
  if (/^Baker/i.test(room)) return 'Baker Building';
  if (/^Silberman/i.test(room)) return 'Silberman';
  if (/^Roosevelt/i.test(room)) return 'Roosevelt House';
  return null;
}

function floorFor(roomNumber, building) {
  const value = roomNumber.trim();
  if (/^C/i.test(value)) return 'C';
  if (building === 'West Building' && (/^WB\d/i.test(value) || /^B\d/i.test(value))) return 'B';
  if (building === 'East Building' && /^B[12]$/i.test(value)) return 'B';
  const digits = value.match(/\d+/)?.[0];
  if (!digits) return 1;
  return Number(digits.length <= 3 ? digits[0] : digits.slice(0, 2)) || 1;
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

function parseArguments(values) {
  const parsed = { term: null, limit: null, record: false, headed: false };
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
  await scrape();
}
