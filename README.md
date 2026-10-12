# Hunter Study Spaces — Capstone

This repository rebuilds the Hunter Study Spaces project one milestone at a
time. The first milestone is a standalone data collector for Hunter College's
public course schedule on CUNY Global Search.

## Scraper setup

```bash
npm install
npx playwright install chromium
```

Run a complete scrape for the Fall 2026 term:

```bash
npm run scrape
```

Fall 2026 is pinned as the default for this capstone. Override it explicitly
when a future semester begins:

```bash
npm run scrape -- --term "2027 Spring Term"
```

The scraper writes:

- `data/hunter-all-subjects-schedule.json` — physical Hunter sections and their
  meeting schedules (the compatibility filename used by the original app)
- `data/hunter-room-inventory.json` — unique physical rooms derived from those
  sections
- `data/scrape-summary.json` — term, counts, failures, and completion status

An unsuccessful or intentionally limited run writes `data/scrape-last-run.json`
instead, so it cannot replace the metadata for the last complete dataset.

Every subject is checkpointed to a `.partial.json` file. The final schedule is
only replaced when every requested subject succeeds.

## Record a presentation video

Playwright can record the browser itself, so a separate screen recorder is not
required:

```bash
npm run scrape:record -- --term "2026 Fall Term"
```

Recordings are saved under `recordings/` as 1280×720 WebM files. Recording mode
adds short pauses and on-page captions so the navigation is easy to follow in a
class presentation. To make a shorter rehearsal video, scrape only the first
three subjects:

```bash
npm run scrape:record -- --term "2026 Fall Term" --limit 3
```

Do not use a limited run as the application's final dataset.

For the recommended short classroom demonstration, run:

```bash
npm run scrape:demo -- --term "2026 Fall Term"
```

This records the complete navigation flow and the first three subject searches
without overwriting the full dataset.

If your presentation software needs MP4, convert the finished recording with:

```bash
ffmpeg -i recordings/cuny-scrape-TIMESTAMP.webm \
  -c:v libx264 -pix_fmt yuv420p recordings/cuny-scrape-presentation.mp4
```

## Import the original complete scrape

If CUNY Global Search is temporarily unavailable, validate and import the last
complete dataset from the original project:

```bash
npm run data:import -- "/path/to/original/backend/data"
```

The import refuses incomplete source data and rebuilds the room inventory from
the imported schedule. Run a fresh full scrape when CUNY Global Search returns.

## Availability engine

The scraper data can be queried through a framework-independent availability
engine. It treats the dataset as a typical week during the Fall 2026 term.

```js
import { createAvailabilityEngine } from 'hunter-study-spaces-capstone';

const engine = createAvailabilityEngine({ sections, rooms, summary });
const available = engine.findAvailableRooms({
  day: 'Tuesday',
  time: '14:30',
  building: 'West Building',
  floor: '4',
});
```

The engine also exposes `getRoomSchedule()`, `getFilterOptions()`, and
`getMetadata()`. See [the backend handoff guide](docs/availability-engine.md)
for the complete interface, validation errors, and Express integration example.
