import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pptxgen from 'pptxgenjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_DIR = path.join(ROOT, 'presentation');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'availability-engine-update.pptx');

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'Brian Almazo';
pptx.company = 'Hunter College';
pptx.subject = 'Hunter Study Spaces availability engine update';
pptx.title = 'Hunter Study Spaces — Availability Engine';
pptx.lang = 'en-US';
pptx.theme = {
  headFontFace: 'Georgia',
  bodyFontFace: 'Arial',
  lang: 'en-US',
};
pptx.defineSlideMaster({
  title: 'HUNTER',
  background: { color: 'F7F3EA' },
  objects: [
    { rect: { x: 0, y: 0, w: 13.333, h: 0.1, fill: { color: '1F443D' }, line: { color: '1F443D' } } },
    { text: { text: 'HUNTER STUDY SPACES', options: { x: 0.55, y: 7.13, w: 3.2, h: 0.18, fontFace: 'Arial', fontSize: 8.5, bold: true, color: '1F443D', margin: 0 } } },
    { text: { text: 'Based on the Fall 2026 course schedule', options: { x: 8.35, y: 7.13, w: 4.43, h: 0.18, fontFace: 'Arial', fontSize: 8.5, color: '655F57', align: 'right', margin: 0 } } },
  ],
  slideNumber: { x: 12.88, y: 7.1, w: 0.2, h: 0.2, color: '655F57', fontSize: 8.5, align: 'right' },
});

const C = {
  purple: '1F443D',
  purpleDark: '193A35',
  purpleLight: 'DDE8E3',
  gold: '9A620E',
  goldLight: 'EFE1C2',
  green: '2E7058',
  greenLight: 'DDEADF',
  red: '9A4D3D',
  redLight: 'EEDDD6',
  ink: '202D30',
  muted: '655F57',
  line: 'CFC7B9',
  charcoal: '2E2E2D',
  cream: 'F7F3EA',
  white: 'FFFFFF',
};

function addHeader(slide, title, eyebrow, number) {
  slide.addText(eyebrow.toUpperCase(), {
    x: 0.58, y: 0.38, w: 4.2, h: 0.22,
    fontFace: 'Arial', fontSize: 9.5, bold: true, color: C.gold, charSpacing: 1.8, margin: 0,
  });
  slide.addText(title, {
    x: 0.55, y: 0.67, w: 11.7, h: 0.55,
    fontFace: 'Georgia', fontSize: 25, bold: true, color: C.ink, margin: 0, breakLine: false,
  });
  slide.addShape(pptx.ShapeType.ellipse, {
    x: 12.28, y: 0.48, w: 0.46, h: 0.46,
    fill: { color: C.purple }, line: { color: C.purple },
  });
  slide.addText(String(number), {
    x: 12.28, y: 0.57, w: 0.46, h: 0.16,
    fontSize: 10, bold: true, color: C.white, align: 'center', margin: 0,
  });
}

function roundedBox(slide, { x, y, w, h, title, body, fill = C.white, line = C.line, titleColor = C.ink, bodyColor = C.muted, titleSize = 15, bodySize = 10.5 }) {
  slide.addShape(pptx.ShapeType.rect, {
    x, y, w, h,
    fill: { color: fill },
    line: { color: line, width: 1.1 },
  });
  slide.addText(title, {
    x: x + 0.16, y: y + 0.19, w: w - 0.32, h: 0.35,
    fontFace: 'Georgia', fontSize: titleSize, bold: true, color: titleColor, align: 'center', valign: 'mid', margin: 0,
  });
  if (body) {
    slide.addText(body, {
      x: x + 0.16, y: y + 0.61, w: w - 0.32, h: h - 0.77,
      fontFace: 'Arial', fontSize: bodySize, color: bodyColor, align: 'center', valign: 'mid', margin: 0.02,
      breakLine: false, fit: 'shrink',
    });
  }
}

function arrow(slide, x, y, w = 0.35, color = C.purple) {
  slide.addShape(pptx.ShapeType.line, {
    x, y, w, h: 0,
    line: { color, width: 2.2, endArrowType: 'triangle' },
  });
}

function pill(slide, text, x, y, w, fill, color = C.ink) {
  slide.addShape(pptx.ShapeType.rect, {
    x, y, w, h: 0.38,
    fill: { color: fill }, line: { color: fill },
  });
  slide.addText(text, {
    x: x + 0.08, y: y + 0.105, w: w - 0.16, h: 0.14,
    fontSize: 9.5, bold: true, color, align: 'center', margin: 0,
  });
}

// Slide 1
{
  const slide = pptx.addSlide('HUNTER');
  addHeader(slide, 'From Scraped Data to a Searchable Schedule', 'Availability Engine — Data Preparation', 1);
  slide.addText('The engine keeps the original CUNY values, then builds a validated model optimized for room searches.', {
    x: 0.58, y: 1.34, w: 9.35, h: 0.35, fontSize: 14, color: C.muted, margin: 0,
  });
  pill(slide, '846 PHYSICAL SECTIONS', 10.15, 1.24, 1.25, C.purpleLight, C.purple);
  pill(slide, '218 ROOMS', 11.55, 1.24, 1.0, C.goldLight, C.purpleDark);

  const steps = [
    ['846 class sections', 'Fall 2026 physical meetings'],
    ['Validate fields', 'Class · room · day · time'],
    ['Normalize schedule', 'MoWeFr → Mo · We · Fr'],
    ['Connect 218 rooms', 'Building · floor · room ID'],
    ['Build search index', 'Room + weekday lookup'],
  ];
  const xs = [0.55, 3.05, 5.55, 8.05, 10.55];
  const fills = [C.purpleLight, C.white, C.goldLight, C.white, C.greenLight];
  const lines = [C.purple, C.line, C.gold, C.line, C.green];
  steps.forEach(([title, body], i) => {
    roundedBox(slide, { x: xs[i], y: 2.3, w: 2.2, h: 1.55, title, body, fill: fills[i], line: lines[i], titleSize: 14, bodySize: 10 });
    if (i < steps.length - 1) arrow(slide, xs[i] + 2.23, 3.08, 0.25);
  });

  slide.addShape(pptx.ShapeType.rect, {
    x: 0.75, y: 4.5, w: 11.82, h: 1.62,
    fill: { color: C.purpleDark }, line: { color: C.purpleDark },
  });
  slide.addText('WHY NORMALIZE?', {
    x: 1.05, y: 4.82, w: 2.05, h: 0.25,
    fontSize: 11, bold: true, color: C.gold, charSpacing: 1.5, margin: 0,
  });
  slide.addText('The backend no longer needs to understand CUNY strings. It receives consistent weekdays, numeric times, room IDs, buildings, and floors.', {
    x: 3.0, y: 4.72, w: 8.85, h: 0.62,
    fontSize: 16.5, bold: true, color: C.white, margin: 0, valign: 'mid',
  });
  slide.addText('Result: faster queries, clearer validation, and one shared data contract for the team.', {
    x: 3.0, y: 5.42, w: 8.85, h: 0.28,
    fontSize: 12, color: 'DCCFE8', margin: 0,
  });
  slide.addNotes('The raw scraper output is still preserved. The availability engine creates a normalized internal representation so the backend does not have to repeatedly parse CUNY date, day, and time strings. Every one of the 846 sections is connected to one of the 218 known rooms.');
}

// Slide 2
{
  const slide = pptx.addSlide('HUNTER');
  addHeader(slide, 'Determining Whether a Room Is Available', 'Availability Engine — Calculation', 2);
  slide.addText('A single search moves through the same rules for every matching room.', {
    x: 0.58, y: 1.34, w: 8.4, h: 0.35, fontSize: 14, color: C.muted, margin: 0,
  });

  const steps = [
    ['Weekday + time', 'Tuesday · 14:30'],
    ['Apply filters', 'Building · floor'],
    ['Check room classes', 'Indexed by weekday'],
    ['Class happening?', 'Start ≤ time < end'],
    ['Return room', 'Available now'],
    ['Find next class', 'Duration + course'],
  ];
  const xs = [0.35, 2.5, 4.65, 6.8, 8.95, 11.1];
  steps.forEach(([title, body], i) => {
    let fill = C.white;
    let line = C.line;
    if (i === 3) { fill = C.redLight; line = C.red; }
    if (i === 4) { fill = C.greenLight; line = C.green; }
    if (i === 5) { fill = C.goldLight; line = C.gold; }
    roundedBox(slide, { x: xs[i], y: 2.05, w: 1.88, h: 1.36, title, body, fill, line, titleSize: 12.5, bodySize: 9.5 });
    if (i < steps.length - 1) arrow(slide, xs[i] + 1.91, 2.72, 0.2);
  });

  slide.addShape(pptx.ShapeType.rect, {
    x: 0, y: 3.65, w: 13.333, h: 3.25,
    fill: { color: C.charcoal }, line: { color: C.charcoal },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.6, y: 3.9, w: 3.18, h: 1.7,
    fill: { color: C.purple }, line: { color: C.purple },
  });
  slide.addText('OCCUPANCY RULE', {
    x: 0.88, y: 4.2, w: 2.6, h: 0.23, fontSize: 10.5, bold: true, color: C.gold, charSpacing: 1.3, align: 'center', margin: 0,
  });
  slide.addText('class start ≤ selected time < class end', {
    x: 0.9, y: 4.67, w: 2.55, h: 0.42, fontSize: 16, bold: true, color: C.white, align: 'center', margin: 0,
  });

  slide.addText('10:00 AM', { x: 4.25, y: 4.0, w: 1, h: 0.25, fontSize: 10.5, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addText('11:00 AM', { x: 7.05, y: 4.0, w: 1, h: 0.25, fontSize: 10.5, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addText('12:00 PM', { x: 9.85, y: 4.0, w: 1, h: 0.25, fontSize: 10.5, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addShape(pptx.ShapeType.rect, { x: 4.72, y: 4.45, w: 2.82, h: 0.62, fill: { color: C.red }, line: { color: C.red } });
  slide.addShape(pptx.ShapeType.rect, { x: 7.54, y: 4.45, w: 2.82, h: 0.62, fill: { color: C.green }, line: { color: C.green } });
  slide.addText('OCCUPIED', { x: 5.35, y: 4.65, w: 1.55, h: 0.18, fontSize: 11, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addText('AVAILABLE · 60 MIN', { x: 7.98, y: 4.65, w: 1.95, h: 0.18, fontSize: 11, bold: true, color: C.white, align: 'center', margin: 0 });
  [4.72, 7.54, 10.36].forEach((x) => slide.addShape(pptx.ShapeType.line, { x, y: 4.25, w: 0, h: 1.05, line: { color: C.white, transparency: 25, width: 1.4 } }));
  slide.addText('Class ends → room becomes available', { x: 6.43, y: 5.32, w: 2.85, h: 0.25, fontSize: 10.5, bold: true, color: '87C8AA', align: 'center', margin: 0 });
  slide.addText('Next class begins', { x: 9.45, y: 5.32, w: 1.82, h: 0.25, fontSize: 10.5, bold: true, color: 'E7C778', align: 'center', margin: 0 });

  slide.addShape(pptx.ShapeType.rect, { x: 4.25, y: 5.92, w: 6.6, h: 0.62, fill: { color: C.goldLight }, line: { color: C.gold, width: 1 } });
  slide.addText('Available results include the next class and the number of minutes until it begins.', {
    x: 4.55, y: 6.12, w: 6.0, h: 0.2, fontSize: 12, bold: true, color: C.purpleDark, align: 'center', margin: 0,
  });
  slide.addNotes('A class occupies its room at the exact start time but not at the exact end time. For a ten-to-eleven class, the room is occupied at 10:00 and 10:30, then available at 11:00. If the next class starts at noon, the result reports sixty available minutes and the next class details.');
}

// Slide 3
{
  const slide = pptx.addSlide('HUNTER');
  addHeader(slide, 'One Availability Engine, Multiple API Endpoints', 'Backend Handoff', 3);
  slide.addText('The backend teammate can expose the engine without duplicating schedule parsing or room logic.', {
    x: 0.58, y: 1.34, w: 10.2, h: 0.35, fontSize: 14, color: C.muted, margin: 0,
  });

  const layers = [
    ['Frontend search', 'Day · time · building · floor', C.purpleLight, C.purple],
    ['Express API', 'HTTP parameters + responses', C.white, C.line],
    ['Availability engine', 'Filters · occupancy · next class', C.goldLight, C.gold],
    ['Fall 2026 data', '846 sections + 218 rooms', C.greenLight, C.green],
  ];
  const xs = [0.7, 3.77, 6.84, 9.91];
  layers.forEach(([title, body, fill, line], i) => {
    roundedBox(slide, { x: xs[i], y: 2.0, w: 2.65, h: 1.15, title, body, fill, line, titleSize: 14, bodySize: 9.5 });
    if (i < layers.length - 1) arrow(slide, xs[i] + 2.7, 2.58, 0.28);
  });

  slide.addShape(pptx.ShapeType.rect, { x: 0.7, y: 3.72, w: 5.55, h: 2.35, fill: { color: C.purpleDark }, line: { color: C.purpleDark } });
  slide.addText('ENGINE CALL', { x: 1.0, y: 4.02, w: 1.5, h: 0.2, fontSize: 10, bold: true, color: C.gold, charSpacing: 1.4, margin: 0 });
  slide.addText('engine.findAvailableRooms({\n  day: "Tuesday",\n  time: "14:30",\n  building: "West Building",\n  floor: "4"\n});', {
    x: 1.0, y: 4.42, w: 4.82, h: 1.32, fontFace: 'Courier New', fontSize: 13.5, color: C.white, breakLine: false, margin: 0,
  });

  slide.addText('RECOMMENDED ROUTES', { x: 6.75, y: 3.82, w: 2.35, h: 0.25, fontSize: 10, bold: true, color: C.purple, charSpacing: 1.2, margin: 0 });
  const routes = [
    ['/api/rooms/available', 'Search'],
    ['/api/rooms/:roomId/schedule', 'Schedule'],
    ['/api/rooms/filters', 'Filters'],
    ['/api/schedule/metadata', 'Term'],
  ];
  routes.forEach(([route, label], i) => {
    const y = 4.25 + i * 0.52;
    pill(slide, label.toUpperCase(), 6.75, y, 0.86, i === 0 ? C.goldLight : C.purpleLight, C.purpleDark);
    slide.addText(route, { x: 7.82, y: y + 0.09, w: 4.25, h: 0.2, fontFace: 'Courier New', fontSize: 11.2, bold: true, color: C.ink, margin: 0 });
  });
  slide.addNotes('The engine is framework-independent. It owns validation, filters, room occupancy, sorting, next-class calculations, room schedules, and metadata. The Express layer only translates HTTP query parameters into engine calls and serializes the result.');
}

// Slide 4
{
  const slide = pptx.addSlide('HUNTER');
  addHeader(slide, 'Verifying the Availability Engine', 'Testing and Results', 4);
  slide.addText('The new calculations were tested with focused fixtures and the complete Fall 2026 dataset.', {
    x: 0.58, y: 1.34, w: 9.7, h: 0.35, fontSize: 14, color: C.muted, margin: 0,
  });

  slide.addShape(pptx.ShapeType.rect, { x: 0.65, y: 1.95, w: 3.2, h: 3.58, fill: { color: C.green }, line: { color: C.green } });
  slide.addText('11 / 11', { x: 0.95, y: 2.5, w: 2.6, h: 0.75, fontSize: 41, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addText('TESTS PASSED', { x: 1.0, y: 3.42, w: 2.5, h: 0.3, fontSize: 14, bold: true, color: 'D9F5E9', charSpacing: 1.3, align: 'center', margin: 0 });
  slide.addShape(pptx.ShapeType.line, { x: 1.2, y: 4.02, w: 2.1, h: 0, line: { color: '80C9AA', width: 1.2 } });
  slide.addText('0 failed', { x: 1.05, y: 4.25, w: 2.4, h: 0.3, fontSize: 17, bold: true, color: C.white, align: 'center', margin: 0 });
  slide.addText('All 846 sections\nAll 218 rooms', { x: 1.0, y: 4.72, w: 2.5, h: 0.55, fontSize: 12, color: 'D9F5E9', align: 'center', margin: 0 });

  const tests = [
    ['Time parsing', 'Noon · midnight · 24-hour'],
    ['Day parsing', 'MoWeFr · TuTh'],
    ['Boundaries', 'Exact class start and end'],
    ['Search filters', 'Building · floor · Sunday'],
    ['Next class', 'Duration and course details'],
    ['Safety checks', 'Invalid and mismatched data'],
  ];
  tests.forEach(([title, body], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    roundedBox(slide, {
      x: 4.25 + col * 4.18, y: 1.95 + row * 1.18, w: 3.78, h: 0.92,
      title, body, fill: C.white, line: C.line, titleSize: 12.5, bodySize: 9.5,
    });
  });

  slide.addShape(pptx.ShapeType.rect, { x: 4.25, y: 5.62, w: 7.96, h: 0.9, fill: { color: C.goldLight }, line: { color: C.gold, width: 1.1 } });
  slide.addText('REAL-DATA CHECK', { x: 4.52, y: 5.88, w: 1.45, h: 0.2, fontSize: 9.5, bold: true, color: C.purple, charSpacing: 1.1, margin: 0 });
  slide.addText('Tuesday · 2:30 PM · West Building · Floor 4', { x: 6.0, y: 5.76, w: 3.45, h: 0.22, fontSize: 12, bold: true, color: C.ink, margin: 0 });
  slide.addText('8 available rooms', { x: 9.62, y: 5.75, w: 2.22, h: 0.28, fontSize: 16, bold: true, color: C.green, align: 'right', margin: 0 });
  slide.addText('The engine is ready for the backend without duplicating scraper or scheduling logic.', { x: 4.52, y: 6.18, w: 7.05, h: 0.2, fontSize: 10.5, color: C.muted, margin: 0 });
  slide.addNotes('The test suite covers time conversion, combined weekday codes, exact boundaries, filters, next-class calculations, rooms with no later class, Sunday behavior, invalid inputs, incomplete datasets, and all 846 real sections. A real query for Tuesday at 2:30 PM on West Building floor four returned eight available rooms.');
}

mkdirSync(OUTPUT_DIR, { recursive: true });
await pptx.writeFile({ fileName: OUTPUT_FILE, compression: true });
console.log(`Created ${OUTPUT_FILE}`);
