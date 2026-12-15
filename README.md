# Hunter Study Space Finder

Helps Hunter College students find an empty classroom to study in. A scraper collects Hunter's class schedule from CUNY Global Search, the backend stores it along with student accounts, and the frontend lets students search for free rooms.

This repository holds all three parts. Each was built on its own branch, and each is its own npm project:

| Folder | What it is | Built with |
|---|---|---|
| [`web-scraper/`](web-scraper/) | Collects the schedule from CUNY Global Search, plus an engine that works out which rooms are free | Node.js, Playwright, Cheerio |
| [`backend/`](backend/) | The API: student accounts, rooms and class sections | Node.js, Express 5, MongoDB Atlas |
| [`frontend/`](frontend/) | The website students use | React 19, TypeScript, Vite |

> **Status:** the frontend and backend are connected for **accounts, room search, check-ins, study
plans and room updates**. Room search asks the backend which rooms are free, from the scraped
schedule. Favorites are the one student feature still kept only in the browser. See [What's not
connected yet](#whats-not-connected-yet).

## Contents

- [How the parts fit together](#how-the-parts-fit-together)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Web scraper](#web-scraper)
- [Automatic schedule refresh](#automatic-schedule-refresh)
- [Backend](#backend)
- [Frontend](#frontend)
- [Check-ins, study plans and room updates](#check-ins-study-plans-and-room-updates)
- [Testing](#testing)
- [What's not connected yet](#whats-not-connected-yet)
- [More documentation](#more-documentation)

---

## How the parts fit together

```
CUNY Global Search
   │   web-scraper: npm run scrape (weekly in GitHub Actions, as a pull request)
   ▼
web-scraper/data/*.json      the schedule, the room list, and a summary of the scrape
   │   loaded by the backend's seed scripts (npm run seed:rooms, npm run seed:sections)
   ▼
MongoDB Atlas                rooms, class sections, student accounts
   │
   ▼
backend API                  http://localhost:3001
   │   everything goes through Vite's /api proxy while developing
   │   accounts, room search, check-ins, plans and room updates: connected
   │   favorites: kept in the browser only
   ▼
frontend                     the website
```

The schedule is scraped, not live: a weekly job refreshes it (see [Automatic schedule refresh](#automatic-schedule-refresh)), and the data can hold several terms at once. The data committed today is the **2026 Fall Term**: 846 class sections in 218 rooms across 7 buildings, all meeting between 2026-08-28 and 2026-12-21.

### Repository layout

```
Capstone-Project/
├── .github/workflows/       the weekly refresh and the database seeding
├── backend/
│   ├── server.js            starts the API
│   ├── routes/              the API endpoints: auth, users, rooms, availability, check-ins,
│   │                        plans (planned-sessions), room updates (discussions) and admin
│   ├── middleware/          the login check, the admin check, the optional login check,
│   │                        rate limits, errors
│   ├── services/            email.js (verification codes), new-york-time.js, the
│   │                        check-in and plan rules, and checkin-history.js (the admin view)
│   ├── scripts/             seed scripts that load rooms and sections into the database
│   └── tests/               unit tests (node:test) and the end-to-end suite (Python)
├── docs/
│   └── room-updates.md      room updates: setup, moderation, API
├── frontend/
│   ├── src/api/             apiRequest plus one module per feature (auth, rooms, availability,
│   │                        checkins, plans, discussions)
│   ├── src/pages/           one component per screen
│   ├── src/components/      room cards and result lists; checkin/ and discussion/ hold the
│   │                        check-in dialog and the room updates, landing/ the home page
│   ├── src/state/           login, check-in, and search and favorites state
│   ├── src/utils/           search rules, form validation, time helpers; newYorkTime.ts
│   │                        mirrors backend/services/new-york-time.js
│   ├── src/test/            the tests (Vitest), arranged like src/; fixtures/ holds sample rooms
│   └── docs/                progress report
└── web-scraper/
    ├── scraper/             the CUNY Global Search scraper
    ├── scripts/             imports an older complete scrape; the refresh safety check
    ├── lib/                 the availability engine, term planning, merging, the safety check
    ├── data/                the scraped data (committed); the backend's seed scripts read it
    ├── test/                parser, engine, term planning, merge and safety check tests
    │   └── fixtures/        fake Winter, Spring and Summer data for the tests
    └── docs/                availability engine guide
```

---

## Requirements

| You need | For | Notes |
|---|---|---|
| **Node.js 22.13 or newer** (but not 23 or 25) | Everything | The frontend's test tools only support 22.13+, 24, and 26 and newer. The project is developed on Node 26 |
| **Python 3** | Backend tests | Standard library only, so there's nothing to install |
| **A MongoDB Atlas connection string** | Backend | Ask the team for it |
| **Chromium for Playwright** | Scraping | `npx playwright install chromium`. Only needed to run a scrape, not for the scraper's tests |

Each folder has its own `package.json`, so run `npm install` inside each folder you use. There's nothing to install at the top level.

---

## Quick start

To run the backend and the frontend on your machine (create `backend/.env` first, as described in [Backend → Setup](#setup)):

```
# Terminal 1: the backend, from the top-level folder
cd backend
npm install
npm run seed:rooms
npm run seed:sections
npm run dev                  # the API runs at http://localhost:3001

# Terminal 2: the frontend, from the top-level folder
cd frontend
npm install
npm run dev                  # open the URL Vite prints (usually http://localhost:5173)
```

Start the backend first. The frontend sends its `/api` requests to `http://localhost:3001`, so sign up, verification and login only work while the backend is running. With `EMAIL_PROVIDER` unset, the verification code is printed in Terminal 1.

You don't need to run the scraper to get started. The current data is already in `web-scraper/data/`.

---

## Web scraper

`web-scraper/` collects Hunter College's public course schedule from CUNY Global Search, keeping only sections that meet in a physical Hunter room. It also contains the availability engine, which works out which rooms are free at a given time from the scraped data.

Run the commands below inside `web-scraper/`, unless a step says otherwise.

### Installing

```
cd web-scraper
npm install
npx playwright install chromium
```

### Running a scrape

```
npm run scrape                                   # refresh: scrape the terms that need it (below)
npm run scrape:terms                             # print the terms CUNY lists, write nothing
npm run scrape -- --term "2027 Spring Term"      # one term, exactly as CUNY's dropdown shows it
```

`npm run scrape` is the refresh the weekly job runs. It reads `data/scrape-summary.json`, asks CUNY which terms it lists, and decides:

- Terms that haven't ended yet are scraped again.
- The next term is added once CUNY lists it. Terms are ordered Winter, Spring, Summer, Fall, and Fall YYYY is followed by Winter YYYY+1. If the next term isn't listed yet, it's just not added.
- Terms that have ended are dropped, except that the most recent ended term is kept if nothing else would remain, so the data is never empty.

A term's start and end dates come from the data: its earliest meeting start and its latest meeting end. There is no hard-coded calendar. The planning is in `lib/term-plan.js`.

`--term` scrapes one term and merges it into the existing data (other terms stay). It also reads `CUNY_TERM`, and without either, the default is the 2026 Fall Term.

It writes three files to `data/`:

| File | Contents |
|---|---|
| `hunter-all-subjects-schedule.json` | Every physical Hunter section, each with its `term`, and when it meets |
| `hunter-room-inventory.json` | Every room ever seen, with `firstSeenTerm` and `lastSeenTerm` |
| `scrape-summary.json` | One entry per term: when it was scraped, counts, failed subjects, whether it was complete, and its start and end dates |

**Rooms are permanent.** A refresh never deletes a room; it only adds new ones and moves `lastSeenTerm` forward. A room with no classes in a term is simply free.

A bad run can't overwrite good data. Each subject is saved to a `.partial.json` checkpoint as the scrape goes, and the files are written together (each through a temporary file) only after the merge. A term whose scrape failed or was incomplete **keeps its previous sections and summary entry**, the run says which term failed, and the exit code is non-zero. A run shortened with `--limit` never writes data; it only writes `data/scrape-last-run.json`.

To load new data into the database, merge it to `main` and run `npm run seed:rooms` and then `npm run seed:sections` in `backend/` (the [seed workflow](#automatic-schedule-refresh) does this).

### Recording a presentation video

Playwright can record the browser itself, so you don't need a screen recorder:

```
npm run scrape:record -- --term "2026 Fall Term"             # records a full scrape
npm run scrape:demo -- --term "2026 Fall Term"               # recommended class demo: the first 3 subjects
npm run scrape:record -- --term "2026 Fall Term" --limit 3   # the same short run, as a rehearsal
```

Recordings are saved in `recordings/` as 1280×720 WebM files. Recording mode adds short pauses and on-page captions, so the navigation is easy to follow in a presentation. Short runs never replace the full dataset, and they shouldn't be used as the app's data.

If your presentation software needs MP4, convert the recording:

```
ffmpeg -i recordings/cuny-scrape-TIMESTAMP.webm \
  -c:v libx264 -pix_fmt yuv420p recordings/cuny-scrape-presentation.mp4
```

### Importing an older complete scrape

If CUNY Global Search is down, you can import the last complete dataset from the original project instead:

```
npm run data:import -- "/path/to/original/backend/data"
```

It refuses incomplete data and rebuilds the room list from the imported schedule, in the multi-term format. Run a fresh scrape when CUNY Global Search is back.

### Availability engine

`lib/availability-engine.js` answers "which rooms are free?" from the three data files. It's plain JavaScript: it doesn't start a server or connect to a database, so the backend can wrap it in API routes. It is date-aware: a section only blocks its room on dates from its own first to its last meeting date, inclusive, so a Fall class never blocks a date in the winter break or in Spring.

```js
import { createAvailabilityEngine } from 'hunter-study-spaces-capstone';   // web-scraper's package name

const engine = createAvailabilityEngine({ sections, rooms, summary });
const available = engine.findAvailableRooms({
  date: '2027-02-02',   // a New York calendar date; the weekday comes from it
  time: '14:30',
  building: 'West Building',
  floor: '4',
});
```

A query may give `date`, `day`, or both (they must agree). With only `day`, the date is the next such weekday in New York, today included. It also has `getRoomSchedule()`, `hasRoom()`, `getFilterOptions()` and `getMetadata()`. The full interface, its
error codes and an Express example are in
[web-scraper/docs/availability-engine.md](web-scraper/docs/availability-engine.md). The backend
builds one engine from the files in `data/` (`backend/routes/availability.js`) and uses it for room
search, check-ins and study plans. Every backend caller passes a date.

---

## Automatic schedule refresh

Two GitHub Actions workflows in `.github/workflows/` keep the schedule current.

**`refresh-schedule.yml`** runs every Sunday at 09:00 UTC, and on demand. It checks out `main`, scrapes with `npm run scrape`, runs the scraper tests and the safety check, and, if the schedule or room list changed, opens or updates a pull request to `main` from the branch `bot/schedule-refresh`. The pull request body is the safety check's summary: terms added, dropped and updated, section counts per term, and new rooms. Render deploys `main`, so nothing goes live until someone merges that pull request. If the safety check fails, no pull request is opened and the job fails.

**`seed-schedule.yml`** runs when a push to `main` changes `web-scraper/data/**` (that is, after the pull request is merged), and on demand. It runs `npm run seed:rooms` and then `npm run seed:sections` in `backend/`. `seed:rooms` only adds and updates rooms and never deletes one. `seed:sections` replaces the sections of every term in the file, one transaction per term, and leaves any other term in the database untouched.

Setup:

- Add the repository secret **`MONGODB_URI`** (Settings, Secrets and variables, Actions). If it's empty the seed workflow skips with a notice instead of failing.
- The database must accept connections from GitHub's runners. On MongoDB Atlas, add them under Network Access (GitHub's addresses change, so this usually means allowing `0.0.0.0/0` with a strong database password).
- In Settings, Actions, General, allow "Read and write permissions" and "Allow GitHub Actions to create and approve pull requests".

Run either one by hand from the Actions tab (Run workflow), or run the scrape locally with `npm run scrape` in `web-scraper/`.

**The safety rules** (`npm run check:refresh` in `web-scraper/`, which compares `data/` with the committed version, `HEAD` by default; `--base <ref>` or `--base-dir <dir>` choose another) fail the refresh if:

- any term is incomplete or has failed subjects,
- a term's section count fell by more than 30% compared with the same term's previous data,
- any room disappeared from the inventory,
- a section uses a room that isn't in the inventory, or the data doesn't load in the availability engine.

What the refresh does not do: holidays and cancelled classes are out of scope (students report them through room updates), and it never deletes rooms.

---

## Backend

`backend/` is a Node.js API (Express 5) that stores its data in MongoDB Atlas.

- **Accounts.** Students sign up with a CUNY email (`@hunter.cuny.edu`, `@myhunter.cuny.edu` or `@login.cuny.edu`) and get a 6-digit code to verify it. After verifying, they log in and get a token, which they send with requests that need a login.
  - **Tokens last 1 day.** Requests carrying a valid token check that its account still exists and
    is active, so deletion, suspension and admin-role removal take effect immediately. Every `401`
    that means "this login no longer works" carries `code: "AUTH_REQUIRED"`, and the frontend logs
    the student out when it sees one.
  - **Forgotten passwords** are reset with a 6-digit code, the same way an email is verified:
    `forgot-password` emails the code and `reset-password` sets the new password and logs in.
    Resetting also verifies an account that never was.
  - **The password is set when the email is verified**, not kept from signup. Anyone can sign up with any CUNY address, but only the inbox owner gets the code, so only they choose the password the account keeps. Otherwise someone could sign up with a classmate's email first and log in once the classmate verified it.
  - **The email must be one plain address.** Only letters, digits and `. _ % + -` may come before the `@`. A looser check let `me@gmail.com, x@myhunter.cuny.edu` through, and the mailer sent the code to both addresses.
  - **The auth routes are rate limited** (`backend/middleware/rateLimit.js`). Limits are counted per email (tight) and per IP (loose, because students on campus Wi-Fi can share one IP). A blocked request gets a `429` with `{ error: "Too many attempts. Try again in …" }`.

    | Route | Per email | Per IP |
    |---|---|---|
    | `login` (wrong passwords only) | 10 per 15 min | 100 per 15 min |
    | `signup` | (duplicates are refused anyway) | 30 per hour |
    | `verify-email` (wrong codes only) | 5 guesses per code | 50 per 15 min |
    | `resend-code` and `forgot-password` (shared) | 10 per day | 30 per hour |
    | `reset-password` (wrong codes only, shared with `verify-email`) | 5 guesses per code | 50 per 15 min |

    The counts are kept in memory, so restarting the server resets them.
  - **Deleting an account anonymizes what the student created.** Their room updates (with the
    likes on them), the likes and reports they made, their study plans, their check-in and its
    history (`checkinLog`) stay, but under a random id like `deleted-1a2b3c4d5e6f7a8b` with no
    name or email, and updates show the author as "Deleted student". Upcoming plans are
    cancelled and the check-in is ended, so
    they stop counting in any room. The account itself goes last, so if a step fails the
    student can simply try again. For accounts deleted before this existed, run
    `npm run anonymize:deleted` in `backend/`: it only prints counts (a dry run) until you add
    `-- --apply`.
- **Public reads are limited per IP** to 1,000 a minute, and only `GET` requests count
  (`publicReadLimiter` in `backend/middleware/rateLimit.js`). It is generous because every open page
  checks the check-in counts every 15 seconds and campus Wi-Fi shares IPs. A blocked request gets a
  `429` with `{ error: "Too many requests. Please wait a minute and try again." }`.
- **Room updates, study plans and check-ins** have their own limits, counted per student. Plans and check-ins allow 20 changes a minute each, and a student can have at most 10 upcoming plans, so one account can't inflate a room's "students planning to be here" count. Room updates allow 3 posts and 30 other actions a minute.
  - **Room updates show "Maria G.", not full names.** Anyone can read them, and they often say where a student is right now. The full name stays in the database; only what the API sends is shortened.
- **Errors always come back as JSON** (`backend/middleware/errorHandler.js`), e.g. `{ "error": "Something went wrong. Please try again." }`. The details only go to the server log. Malformed JSON in a request gets a `400`.
- **Rooms.** The 218 rooms where Hunter classes meet. They're permanent (a refresh never deletes one) and read-only: the API only lets you look them up.
- **Sections.** The class sections for every term in the data (846 for Fall 2026 today), with the room, days and times each one meets.
  The database keeps them, but the API doesn't read them from there: availability is worked out from
  the same files in `web-scraper/data/`, which the engine loads when the server starts. A deploy of
  `main` picks up a merged refresh.
- **Room search, check-ins, study plans and room updates.** See [Check-ins, study plans and room
  updates](#check-ins-study-plans-and-room-updates).

Rooms and sections aren't entered by hand. The seed scripts load them from the scraper's files.

### Endpoints

| Endpoint | What it does | Login needed |
|---|---|---|
| `POST /api/auth/signup` | Create an account `{name, email, password}` and send a code. The password needs 8+ characters with an uppercase letter, a lowercase letter and a number | No |
| `POST /api/auth/verify-email` | Check the code `{email, code, password}`, set the account's password, and log in. The password follows the same rules as signup | No |
| `POST /api/auth/resend-code` | Send a new code `{email}` | No |
| `POST /api/auth/forgot-password` | Email a password reset code `{email}`. Same reply whether or not the account exists | No |
| `POST /api/auth/reset-password` | Check the code `{email, code, password}`, set the new password, and log in | No |
| `POST /api/auth/login` | Log in `{email, password}` and get a token | No |
| `GET /api/auth/me` | Get the logged-in user | Yes |
| `GET /api/users/me` | Get your profile | Yes |
| `PATCH /api/users/me` | Change your name `{name}` | Yes |
| `DELETE /api/users/me` | Delete your account `{password}` | Yes |
| `GET /api/rooms` | List rooms; filter with `?building=` and `?floor=` | No |
| `GET /api/rooms/:id` | Get one room, e.g. `/api/rooms/west-bldg-w503` | No |
| `GET /api/availability/filters` | The buildings, floors, days and term coverage the search form offers | No |
| `GET /api/availability?day=&date=&time=&building=&floor=` | Rooms free on that day and time (`time` is `HH:MM`, 07:00 to 22:59; `floor` is optional). `date` (`YYYY-MM-DD`) is optional: with only `day`, the search is for the next such weekday in New York, today included, and a `date` that disagrees with `day` is a `400`. Without `time`, lists the building's rooms with `availabilityKnown: false` | No |
| `GET /api/checkins/counts` | How many students are checked in, per room | No |
| `GET /api/checkins/window/:roomId` | Whether check-ins are open for the room right now, how many minutes are free (`maxMinutes`) and the next class | No |
| `GET /api/checkins/mine` | Your active check-in, or `null` | Yes |
| `PUT /api/checkins/mine` | Check in `{roomId, durationMinutes}`. Checking in to the same room again changes the end time | Yes |
| `DELETE /api/checkins/mine` | Check out | Yes |
| `GET /api/admin/rooms/:roomId/checkins` | A room's check-in history, newest first: `{roomId, items, hasMore}`. Optional `from`, `to` (ISO dates on the start time) and `offset`; 50 per page | Yes, admins only |
| `GET /api/plans/window/:roomId?date=&time=` | How long the room is free at a future start (`date` is `YYYY-MM-DD`, `time` is `HH:MM`, New York time) | No |
| `GET /api/plans/day/:roomId?date=` | Opening hours and class blocks for the room's later check-in timeline | No |
| `GET /api/plans/room/:roomId/count?at=` | How many students plan to be in the room at that time (an ISO timestamp) | No |
| `GET /api/plans/mine` | Your upcoming plans | Yes |
| `POST /api/plans/mine` | Plan a session `{roomId, date, time, durationMinutes}` | Yes |
| `DELETE /api/plans/mine/:id` | Cancel a plan | Yes |
| `GET /api/discussions/room/:roomId?sort=&period=&offset=` | List a room's updates (`sort` is `recent` or `likes`; `period` is `today`, `week` or `all`) | No (a token adds your likes) |
| `POST /api/discussions/room/:roomId` | Post an update `{category, text, relevantUntil}` | Yes |
| `PATCH /api/discussions/post/:postId` | Edit your update; leaving out `relevantUntil` keeps its end time | Yes |
| `DELETE /api/discussions/post/:postId` | Delete your update (an admin can delete any) | Yes |
| `PUT` / `DELETE /api/discussions/post/:postId/like` | Like or unlike an update | Yes |
| `POST /api/discussions/post/:postId/report` | Report an update `{reason}` | Yes |
| `GET /api/admin/dashboard` | Administrative metrics and data health | Yes, admins only |
| `GET` / `PATCH /api/admin/reports[/:id]` | Review and resolve reports | Yes, admins only |
| `GET /api/admin/users[/:id]` | Search users and view safe activity totals | Yes, admins only |
| `PATCH /api/admin/users/:id/status` | Suspend or restore an account with a reason | Yes, admins only |
| `PATCH /api/admin/users/:id/role` | Grant or remove admin access with a reason | Yes, admins only |
| `GET /api/admin/analytics` | Aggregate usage analytics | Yes, admins only |
| `GET /api/admin/data-health` | Scraper and database health | Yes, admins only |
| `GET /api/admin/audit-log` | Append-only administrative action history | Yes, admins only |

Routes that need a login expect the header `Authorization: Bearer <token>`. Public routes that show a little more to logged-in students (reading room updates) accept it too, but there an expired or invalid token is ignored instead of refused (`backend/middleware/optionalAuth.js`).

### Setup

1. **Create `backend/.env`** with these two settings. Never commit this file.

   ```
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/<database-name>
   JWT_SECRET=<any long random string>
   ```

   The database name has to be in the URI, in the path right after the host (the `<database-name>` part). If the password contains `@`, write it as `%40`. The server refuses to start if either setting is missing.

2. **Email (optional).** With only the two settings above, verification codes are printed in the server terminal instead of emailed. That's all you need for local work and for the tests. To send real emails through Gmail, add:

   ```
   EMAIL_PROVIDER=gmail
   EMAIL_USER=<the Gmail address that sends the codes>
   EMAIL_PASS=<a Google App Password for that account>
   ```

   `EMAIL_PASS` is an **App Password**, not the normal Gmail password. To get one, turn on 2-Step Verification for the Google account, then create a password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). Optionally, `EMAIL_FROM` changes the sender name (the default is `Hunter Study Spaces <EMAIL_USER>`).

   On a host that blocks SMTP (including Render's free plan), use Resend's HTTPS API instead:

   ```
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=<a Resend sending API key>
   EMAIL_FROM=Hunter Study Spaces <no-reply@your-verified-domain.com>
   ```

   `EMAIL_FROM` must use a domain verified in Resend. Keep `RESEND_API_KEY` only in the host's environment settings, never in Git.

   Codes are still printed in the terminal while Gmail is on, unless `NODE_ENV=production`. If an email can't be sent, signup still creates the account (the reply has `"emailSent": false`), and the student can request a new code with `resend-code`.

3. **Install the packages and load the data:**

   ```
   cd backend
   npm install
   npm run seed:rooms        # run this first: sections need the rooms
   npm run seed:sections
   ```

   The seed scripts read the scraper's files straight from `web-scraper/data/`, so there's nothing to copy. After a new scrape is merged, run both again to load the new data (the seed workflow does this for you). They're safe to run again: sections are replaced per term instead of added twice, and rooms are only added or updated, never deleted.

4. **Start the server:**

   ```
   npm run dev               # restarts itself when you save a file, including .env
   ```

   The API runs at `http://localhost:3001`. Stop it with **Ctrl+C**. Ctrl+Z only pauses it and keeps the port busy.

5. **When you deploy** behind a host's proxy (Render, Railway, nginx…), add `TRUST_PROXY=1` (the number of proxies in front of the server). Without it the server sees every student as the proxy's IP address, so the per-IP rate limits would be shared by everyone. Don't set it for local work: Vite's proxy doesn't need it.
   Also set `NODE_ENV=production`, or every verification and reset code is printed in the
   server log, where anyone who can read the log could use it.

### Trying it by hand

The verification code is printed in the terminal where the server is running, so you can test without a real inbox. (With `EMAIL_PROVIDER=gmail` it's printed too, except when `NODE_ENV=production`.)

```
# Sign up, then copy the code from the server terminal
curl -X POST localhost:3001/api/auth/signup -H "Content-Type: application/json" \
  -d '{"name":"You","email":"you@myhunter.cuny.edu","password":"Hunter1234"}'

curl -X POST localhost:3001/api/auth/verify-email -H "Content-Type: application/json" \
  -d '{"email":"you@myhunter.cuny.edu","code":"PASTE_CODE","password":"Hunter1234"}'

# Need a new code? Codes expire after 5 minutes
curl -X POST localhost:3001/api/auth/resend-code -H "Content-Type: application/json" \
  -d '{"email":"you@myhunter.cuny.edu"}'

# Rooms
curl "localhost:3001/api/rooms?building=West%20Building&floor=5"
```

---

## Frontend

`frontend/` is the website: React 19 with TypeScript, Vite and React Router.

**Accounts, room search, check-ins, study plans and room updates are all connected to the backend.**
The search form is filled from `GET /api/availability/filters`, and a search calls `GET
/api/availability`. Only favorites are not: saved rooms last until the page is refreshed. Searching
and reading room updates work without logging in; checking in, planning and posting need an account.

### Running it

```
cd frontend
npm install
npm run dev          # open the URL Vite prints (the home page). Start the backend too
npm run build        # type-checks, then builds the production site into dist/
npm run preview      # serves the built site locally
```

### Screens

| Route | Screen |
|---|---|
| `/` | The home page: what the site does, with links to log in, sign up and search |
| `/login` | Log in, or choose **Browse spaces** to continue without an account |
| `/signup` | Create an account |
| `/verify-email` | Enter the 6-digit verification code |
| `/forgot-password` | Get a code by email and choose a new password (linked from Log in) |
| `/spaces` | Find a space by building, day, time and (optionally) floor |
| `/spaces/rooms/:roomId` | One room's details, schedule, check-in and plans, and room updates |
| `/favorites` | Saved spaces |

### How the frontend talks to the backend

- **The proxy.** In development, Vite forwards every request that starts with `/api` to `http://localhost:3001` (`frontend/vite.config.ts`). The browser only ever sees one address, so the backend needs no CORS settings yet.
- **API calls** all go through `apiRequest` in `src/api/request.ts`, with one module per feature:
  `auth.ts`, `rooms.ts`, `availability.ts`, `checkins.ts`, `plans.ts` and `discussions.ts`. A reply
  that isn't OK throws an `ApiError` whose message is the backend's `{ error }` text. A server that
  can't be reached gives an `ApiError` with status `0`.
- **Staying logged in.** `src/state/auth.tsx` keeps the logged-in student. The login token is saved in `localStorage` under `auth_token`. After a refresh, the app asks `GET /api/auth/me` who the token belongs to; an expired token (they last 1 day) is thrown away, and so is one for a deleted account. Logging out just forgets the token.
- **The student flow:**
  - **Sign up:** name, email and password → `/verify-email`. If the email is already registered, the page offers **Log in** or **verify your email**. If the account was created but the email couldn't be sent, the verify page says so and **Resend code** is available.
  - **Verify:** the right code logs the student in and opens `/spaces`. The code is sent with the password, which the backend saves at this step. Coming from Sign up or Log in, the page reuses the password just typed: it's held in memory (`pendingPassword` in `src/state/auth.tsx`), never in storage. After a refresh, or from the **verify your email** link, it asks the student to choose one. The email is also kept in `sessionStorage`, so refreshing the page doesn't lose it. A new code can be requested once a minute, the same limit the backend enforces.
  - **Log in:** opens `/spaces`. If the password is right but the email was never verified, it goes to `/verify-email`; use **Resend code** there for a fresh code.
  - **Header:** shows the student's name and **Log out** while logged in.
- **The frontend and backend check the same signup rules** (three CUNY email domains; a name of 1–100 characters; a password of 8+ characters with an uppercase letter, a lowercase letter and a number). The backend is the one that enforces them. If you change a rule, change it in `frontend/src/utils/validation.ts` and `backend/routes/auth.js` together.

### Check-ins, plans and room updates in the frontend

- `src/components/checkin/` holds the check-in dialog (check in now, or plan for later), the active
  check-in and the list of upcoming plans. The hooks next to them (`useCheckinWorkflow.ts` and
  others) keep the dialog's logic out of the components.
- `src/components/discussion/` holds the student-facing room updates: the post list, composer,
  filters and reporting. `src/admin/` holds the administrator dashboard and report queue.
- `src/state/checkins.tsx` polls the check-in counts every 15 seconds on the search and favorites
  pages.
- `src/utils/newYorkTime.ts` mirrors `backend/services/new-york-time.js` (opening hours and New York
  time), so the dialog and the server agree on what "open" means. Change them together.

---

## Check-ins, study plans and room updates

Three features let students see and share what is happening in a room. They work from the scraped
class schedule and are all in the backend (`routes/checkins.js`, `routes/planned-sessions.js`,
`routes/discussions.js`). All times are New York time.

### Check-ins

A check-in tells other students "I'm studying here now". The room's page shows how many students are
checked in, and a logged-in student can check in for a while.

- **Hours:** 7:00 AM to 11:00 PM. Outside them the server refuses with `409` and code `CLOSED`.
- **Length:** at most 180 minutes, and never past the next scheduled class in that room or 11:00 PM.
  If a class is happening now, or starts too soon, the room can't be checked into (`409`,
  `ROOM_UNAVAILABLE`).
- **One at a time.** A student has one active check-in. Checking in to another room means checking
  out first (`409`, `ALREADY_CHECKED_IN`). Checking in again to the same room changes the end time.
- A check-in ends by itself at its end time. It is not a reservation.
- **History.** The `checkins` collection only holds a student's current stay. Every stay is also
  kept for good in `checkinLog`, one row per stay: `userId`, `roomId`, `startedAt`, `endsAt` (the
  planned end) and `leftEarlyAt` (`null` unless the student checked out early). "Add time"
  extends the same row (only `endsAt` changes, `startedAt` stays), and checking out early sets
  `leftEarlyAt` and ends the row now. Rows are anonymized with the rest of a deleted account's
  data. Admin analytics reads the log in aggregate, and the room history view below reads it for
  one selected room.

#### Admin: room check-in history

Administrators can open a room and see every student who checked in there, newest first: name,
email, start, end, when they left
early, and whether the stay is still active. This is per room only, by design: there is no way to
list one student's check-ins across rooms, and no filter by student. A student whose account was
deleted shows as deleted, with no name or email. Pages hold 50 stays (`offset` for the next page;
`from` and `to` filter by start time; a plain date such as `2026-11-16` means midnight New York
time).

### Study plans

A plan says "I'll be in this room at this time", so students can see how busy a room is likely to
be. Plans don't reserve the room.

- **Start:** within the next 7 calendar days, from 7:00 AM to 10:45 PM. A start less than 5 minutes
  away is refused (`USE_CHECK_IN`): use a check-in instead.
- **Length:** 15 minutes at least, 180 at most, and not past the next class in that room or 11:00 PM
  (`409`, `ROOM_UNAVAILABLE` if a class is on at the start).
- **Limits:** a student can't have two overlapping plans (`409`, `OVERLAPPING_PLAN`) and can have at
  most 10 upcoming plans (`409`, `TOO_MANY_PLANS`). The cap keeps one account from inflating a
  room's planned count.
- Plans are cancelled, not deleted, so cancelled ones disappear from every list and count.

### Room updates

Short notices about a room, such as "locked" or "tutoring here at 3". Anyone can read them.
Logged-in students can post (500 characters, in the General, Locked, Event or Tutoring category,
with an optional end time), edit and delete their own, and like others'. Authors are shown as first
name and last initial ("Maria G."); the full name is never sent. Posts are limited to 3 a minute.

Administrators review reports and remove posts from `/admin/reports`. Grant the first verified
administrator with `npm run admin:grant -- person@myhunter.cuny.edu` inside `backend/`; revoke one
with `npm run admin:revoke -- person@myhunter.cuny.edu`. The final administrator cannot be revoked.
The setup and moderation rules are in [docs/room-updates.md](docs/room-updates.md).

The endpoints for all three are in the [Endpoints](#endpoints) table.

---

## Testing

Each part has its own tests. Run them inside that part's folder after `npm install`.

| Part | Command | What it checks | Also needs |
|---|---|---|---|
| Backend | `cd backend && npm test` | Runs the unit tests, then the end-to-end suite: accounts, both seed scripts, and check-ins (including adding time and the check-in log), plans and room updates, against a real server and the real database | `backend/.env`, Python 3 |
| Backend unit tests | `cd backend && npm run test:unit` | Check-ins, study plans, room updates, availability routes, the seed scripts, rate limits, the login checks, account deletion and the error handler, with stand-in collections | Nothing else: no database |
| Backend end-to-end tests | `cd backend && npm run test:e2e` | Only the end-to-end suite (`npm test -- --only features` runs one group) | `backend/.env`, Python 3 |
| Web scraper | `cd web-scraper && npm test` | Reading CUNY's results pages, the date-aware availability engine, term planning, merging a refresh, the safety check, and the committed dataset (with fake Winter, Spring and Summer data) | Nothing else: no browser or network |
| Frontend | `cd frontend && npm test` | Form validation, search rules, room cards, result messages, the student workflow, check-ins, the API helper, the room page, and the sign up, verification and login screens against a fake backend (Vitest and React Testing Library) | Nothing else: it doesn't need the real backend |

### Backing up and restoring the database

Before running the end-to-end tests or the seed scripts against a real database, save a copy you can roll back to:

```
cd backend
npm run db:backup                                   # saves every collection
npm run db:restore -- <backupDir> --collections rooms,sections           # dry run
npm run db:restore -- <backupDir> --collections rooms,sections --apply   # really restore
```

- Backups go to `~/hssf-db-backups/<database>-<time>/`, outside the repo (`--out <dir>` picks another folder, but never one inside the repo). Each collection is one Extended JSON file, with its indexes and a `manifest.json`. The backup is read back and its counts checked before the command finishes.
- **A backup contains students' emails and password hashes.** Never commit it, share it or upload it.
- `db:restore` is a dry run unless you add `--apply`: it shows the current and backed-up count of each collection and writes nothing. It refuses a backup of a different database (unless `--force-db`).
- Restoring a collection empties it and refills it from the backup (one transaction per collection), so it also discards every write made to it since the backup. That is why you choose collections: restore only `rooms` and `sections` and leave `users` and `checkins` as they are. `--all` restores every collection in the backup.

### Backend tests in detail

The backend suite starts its own copy of the server on port 3099, so it doesn't conflict with `npm
run dev`. It then checks three things:

1. **Accounts.** A new user signs up, gets a code, verifies, logs in, uses the protected routes, and deletes their account. Codes are only printed to the terminal during tests, never emailed. It signs up with one password and verifies with another, then checks that the signup password no longer works. It also checks that wrong passwords for one email are blocked after 10 tries, and that bad input is refused: a non-CUNY email, an email hiding a second address, a verification without a password, a weak password (too short, or missing an uppercase letter, a lowercase letter or a number), a blank or too-long name, a wrong code or password, and a missing token.
2. **Data.** Both seed scripts run twice. Afterwards the database must have exactly one copy of every room and section, and every section must point at a real room.
3. **Features** (the `features` group). A second throwaway account checks the room's check-in
   window, then checks in or, depending on the time of day, is refused because it's closed or a
   class is on, so the test never fails because of when it runs. It finds a free slot in the next 7
   days, creates a plan and checks it in `/mine` and the room's planned count, is refused an
   overlapping plan, and cancels it. It posts a room update and checks the author shows as "Feature
   T.", edits it without an end time and checks the end time stays, likes and unlikes it, reads with
   a bad token (still `200`), and checks that an unknown path under `/api/discussions` is `404` and
   a write without a login is `401`. Last, it deletes the account and checks, through the public
   APIs, that its update is still listed as "Deleted student" with no name or email in the
   response, and that its planned session no longer counts.

Each test prints ✓ or ✗. If a test fails, the tests after it in the same group are skipped, and the command exits with an error.

| Command | Does |
|---|---|
| `npm test` | Runs everything |
| `npm test -- --only auth` | Runs one group: `auth`, `seeds` or `features` (`--only features`) |
| `npm test -- -v` | Also prints the server log and the seed scripts' output |
| `npm test -- --list` | Lists the tests without running them |

The tests use the real database in `.env`. They create two throwaway accounts
(`hssf-test-...@myhunter.cuny.edu`, one for `auth` and one for `features`). At the end, even when
a test fails, they delete both accounts and purge the data the `features` account left behind
(its update, like, plan, check-in and check-in log, which account deletion only anonymizes). They
also reload rooms and sections the same way the seed scripts do.

### Linting

The frontend has no linter yet. Add ESLint, with the React hooks rules, once typescript-eslint
supports TypeScript 7.

---

## What's not connected yet

- **Deployment isn't set up.** The `/api` proxy only exists while `npm run dev` is running. A built site needs either a host that forwards `/api` to the backend, or an API address setting in the frontend plus CORS on the backend.
- **Favorites don't exist in the backend yet.** The frontend keeps favorites only until the page is refreshed.
- **Most of the site doesn't require a login.** Searching and reading room updates work for anyone.
  Only checking in, planning, posting and the account pages need one.
- **The data runs out on 2026-12-21,** when every Fall 2026 section ends. The availability
  engine treats the schedule as a typical week and ignores its dates, so after that day (and on
  holidays) search, check-ins and plans keep following the Fall classes: rooms with a Fall class
  still look busy and can't be checked into. The search page shows a notice when today is outside
  the term's dates. Scrape the next term and restart the backend to fix it.
- **Room updates have no notifications.** Someone on the team has to watch the report queue.

---

## More documentation

- [web-scraper/docs/availability-engine.md](web-scraper/docs/availability-engine.md): the availability engine's full interface, for building the backend routes
- [docs/room-updates.md](docs/room-updates.md): room updates: setup, moderation, API and a manual
  check
- [frontend/docs/FRONTEND_PROGRESS_REPORT_3.md](frontend/docs/FRONTEND_PROGRESS_REPORT_3.md): what the frontend can do, and where it will connect to the backend
