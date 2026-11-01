# Hunter Study Space Finder

Helps Hunter College students find an empty classroom to study in. A scraper collects Hunter's class schedule from CUNY Global Search, the backend stores it along with student accounts, and the frontend lets students search for free rooms.

This repository holds all three parts. Each was built on its own branch, and each is its own npm project:

| Folder | What it is | Built with |
|---|---|---|
| [`web-scraper/`](web-scraper/) | Collects the schedule from CUNY Global Search, plus an engine that works out which rooms are free | Node.js, Playwright, Cheerio |
| [`backend/`](backend/) | The API: student accounts, rooms and class sections | Node.js, Express 5, MongoDB Atlas |
| [`frontend/`](frontend/) | The website students use | React 19, TypeScript, Vite |

> **Status:** the frontend and backend are connected for **sign up, email verification and login**. Searching for rooms still uses sample data, because the backend can't answer "which rooms are free?" yet. See [What's not connected yet](#whats-not-connected-yet).

## Contents

- [How the parts fit together](#how-the-parts-fit-together)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Web scraper](#web-scraper)
- [Backend](#backend)
- [Frontend](#frontend)
- [Testing](#testing)
- [What's not connected yet](#whats-not-connected-yet)
- [More documentation](#more-documentation)

---

## How the parts fit together

```
CUNY Global Search
   │   web-scraper: npm run scrape
   ▼
web-scraper/data/*.json      the schedule, the room list, and a summary of the scrape
   │   loaded by the backend's seed scripts (npm run seed:rooms, npm run seed:sections)
   ▼
MongoDB Atlas                rooms, class sections, student accounts
   │
   ▼
backend API                  http://localhost:3001
   │   sign up, verify, login: connected (through Vite's /api proxy while developing)
   │   rooms and availability: not connected yet
   ▼
frontend                     the website
```

The schedule is scraped once per semester, not live. The current data is the **2026 Fall Term**: 846 class sections in 218 rooms across 7 buildings, all meeting between 2026-08-28 and 2026-12-21.

### Repository layout

```
Capstone-Project/
├── backend/
│   ├── server.js            starts the API
│   ├── routes/              the API endpoints: auth, rooms, users
│   ├── middleware/          the login check for protected routes
│   ├── services/email.js    sends verification codes by Gmail, or prints them in the terminal
│   ├── scripts/             seed scripts that load rooms and sections into the database
│   └── tests/               end-to-end test suite (Python)
├── frontend/
│   ├── src/pages/           one component per screen
│   ├── src/components/      room cards, result lists, page layouts
│   ├── src/state/           search and favorites state (StudentWorkflowProvider)
│   ├── src/utils/           search rules, form validation, time helpers
│   ├── src/data/            sample rooms and availability (temporary)
│   ├── src/test/            the tests (Vitest), arranged like src/
│   └── docs/                progress report
└── web-scraper/
    ├── scraper/             the CUNY Global Search scraper
    ├── scripts/             imports an older complete scrape
    ├── lib/                 the availability engine
    ├── data/                the scraped data (committed); the backend's seed scripts read it
    ├── test/                parser and availability engine tests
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
npm run scrape                                   # full scrape of the 2026 Fall Term, the default
npm run scrape -- --term "2027 Spring Term"      # another term, exactly as CUNY's dropdown shows it
```

It writes three files to `data/`:

| File | Contents |
|---|---|
| `hunter-all-subjects-schedule.json` | Every physical Hunter section and when it meets |
| `hunter-room-inventory.json` | Every room those sections use |
| `scrape-summary.json` | The term, counts, failed subjects, and whether the run was complete |

A bad run can't overwrite good data. Each subject is saved to a `.partial.json` checkpoint as the scrape goes, and the three files are only replaced when every subject succeeds. A run that fails, or is shortened with `--limit`, writes only `data/scrape-last-run.json`.

To load a new scrape into the database, run `npm run seed:rooms` and then `npm run seed:sections` in `backend/`. The seed scripts read these files directly.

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

It refuses incomplete data and rebuilds the room list from the imported schedule. Run a fresh scrape when CUNY Global Search is back.

### Availability engine

`lib/availability-engine.js` answers "which rooms are free?" from the three data files. It's plain JavaScript: it doesn't start a server or connect to a database, so the backend can wrap it in API routes. It treats the data as a typical week of the term.

```js
import { createAvailabilityEngine } from 'hunter-study-spaces-capstone';   // web-scraper's package name

const engine = createAvailabilityEngine({ sections, rooms, summary });
const available = engine.findAvailableRooms({
  day: 'Tuesday',
  time: '14:30',
  building: 'West Building',
  floor: '4',
});
```

It also has `getRoomSchedule()`, `getFilterOptions()` and `getMetadata()`. The full interface, its error codes and an Express example are in [web-scraper/docs/availability-engine.md](web-scraper/docs/availability-engine.md). The backend doesn't use the engine yet.

---

## Backend

`backend/` is a Node.js API (Express 5) that stores its data in MongoDB Atlas.

- **Accounts.** Students sign up with a CUNY email (`@hunter.cuny.edu`, `@myhunter.cuny.edu` or `@login.cuny.edu`) and get a 6-digit code to verify it. After verifying, they log in and get a token, which they send with requests that need a login.
  - **Tokens last 1 day.** Requests aren't checked against the database, so the short lifetime also limits how long a deleted account's token keeps working.
  - **The password is set when the email is verified**, not kept from signup. Anyone can sign up with any CUNY address, but only the inbox owner gets the code, so only they choose the password the account keeps. Otherwise someone could sign up with a classmate's email first and log in once the classmate verified it.
  - **The email must be one plain address.** Only letters, digits and `. _ % + -` may come before the `@`. A looser check let `me@gmail.com, x@myhunter.cuny.edu` through, and the mailer sent the code to both addresses.
  - **The auth routes are rate limited** (`backend/middleware/rateLimit.js`). Limits are counted per email (tight) and per IP (loose, because students on campus Wi-Fi can share one IP). A blocked request gets a `429` with `{ error: "Too many attempts. Try again in …" }`.

    | Route | Per email | Per IP |
    |---|---|---|
    | `login` (wrong passwords only) | 10 per 15 min | 100 per 15 min |
    | `signup` | (duplicates are refused anyway) | 30 per hour |
    | `verify-email` (wrong codes only) | 5 guesses per code | 50 per 15 min |
    | `resend-code` | 10 per day | 30 per hour |

    The counts are kept in memory, so restarting the server resets them.
  - **Deleting an account deletes everything the student created:** their room updates (and the likes and reports on them), the likes and reports they made, their study plans and their check-in. The account itself goes last, so if a step fails the student can simply try again.
- **Room updates, study plans and check-ins** have their own limits, counted per student. Plans and check-ins allow 20 changes a minute each, and a student can have at most 10 upcoming plans, so one account can't inflate a room's "students planning to be here" count. Room updates allow 3 posts and 30 other actions a minute.
  - **Room updates show "Maria G.", not full names.** Anyone can read them, and they often say where a student is right now. The full name stays in the database; only what the API sends is shortened.
- **Errors always come back as JSON** (`backend/middleware/errorHandler.js`), e.g. `{ "error": "Something went wrong. Please try again." }`. The details only go to the server log. Malformed JSON in a request gets a `400`.
- **Rooms.** The 218 rooms where Hunter classes meet. They're read-only: the API only lets you look them up.
- **Sections.** The 846 class sections for Fall 2026, with the room, days and times each one meets. They'll be used to tell whether a room is busy. There's no API for them yet.

Rooms and sections aren't entered by hand. The seed scripts load them from the scraper's files.

### Endpoints

| Endpoint | What it does | Login needed |
|---|---|---|
| `POST /api/auth/signup` | Create an account `{name, email, password}` and send a code. The password needs 8+ characters with an uppercase letter, a lowercase letter and a number | No |
| `POST /api/auth/verify-email` | Check the code `{email, code, password}`, set the account's password, and log in. The password follows the same rules as signup | No |
| `POST /api/auth/resend-code` | Send a new code `{email}` | No |
| `POST /api/auth/login` | Log in `{email, password}` and get a token | No |
| `GET /api/auth/me` | Get the logged-in user | Yes |
| `GET /api/users/me` | Get your profile | Yes |
| `PATCH /api/users/me` | Change your name `{name}` | Yes |
| `DELETE /api/users/me` | Delete your account `{password}` | Yes |
| `GET /api/rooms` | List rooms; filter with `?building=` and `?floor=` | No |
| `GET /api/rooms/:id` | Get one room, e.g. `/api/rooms/west-bldg-w503` | No |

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

   Codes are still printed in the terminal while Gmail is on, unless `NODE_ENV=production`. If an email can't be sent, signup still creates the account (the reply has `"emailSent": false`), and the student can request a new code with `resend-code`.

3. **Install the packages and load the data:**

   ```
   cd backend
   npm install
   npm run seed:rooms        # run this first: sections need the rooms
   npm run seed:sections
   ```

   The seed scripts read the scraper's files straight from `web-scraper/data/`, so there's nothing to copy. After a new scrape, run both again to load the new data. They're safe to run again: they replace the old data instead of adding a second copy.

4. **Start the server:**

   ```
   npm run dev               # restarts itself when you save a file, including .env
   ```

   The API runs at `http://localhost:3001`. Stop it with **Ctrl+C**. Ctrl+Z only pauses it and keeps the port busy.

5. **When you deploy** behind a host's proxy (Render, Railway, nginx…), add `TRUST_PROXY=1` (the number of proxies in front of the server). Without it the server sees every student as the proxy's IP address, so the per-IP rate limits would be shared by everyone. Don't set it for local work: Vite's proxy doesn't need it.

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

**Sign up, email verification and login are connected to the backend. Searching for rooms is not.** A search shows four sample rooms (two in North Building, two in West Building) with a demonstration schedule for Monday and Wednesday. Saved rooms last until the page is refreshed.

### Running it

```
cd frontend
npm install
npm run dev          # open the URL Vite prints; / redirects to /login. Start the backend too
npm run build        # type-checks, then builds the production site into dist/
npm run preview      # serves the built site locally
```

### Screens

| Route | Screen |
|---|---|
| `/login` | Log in, or choose **Browse spaces** to continue without an account |
| `/signup` | Create an account |
| `/verify-email` | Enter the 6-digit verification code |
| `/spaces` | Find a space by building, day, time and (optionally) floor |
| `/spaces/rooms/:roomId` | One room's details and availability |
| `/favorites` | Saved spaces |

### How the frontend talks to the backend

- **The proxy.** In development, Vite forwards every request that starts with `/api` to `http://localhost:3001` (`frontend/vite.config.ts`). The browser only ever sees one address, so the backend needs no CORS settings yet.
- **API calls** are in `src/api/auth.ts`: `signup`, `verifyEmail`, `resendCode`, `login` and `getMe`. A reply that isn't OK throws an `ApiError` whose message is the backend's `{ error }` text.
- **Staying logged in.** `src/state/auth.tsx` keeps the logged-in student. The login token is saved in `localStorage` under `auth_token`. After a refresh, the app asks `GET /api/auth/me` who the token belongs to; an expired token (they last 1 day) is thrown away, and so is one for a deleted account. Logging out just forgets the token.
- **The student flow:**
  - **Sign up:** name, email and password → `/verify-email`. If the email is already registered, the page offers **Log in** or **verify your email**. If the account was created but the email couldn't be sent, the verify page says so and **Resend code** is available.
  - **Verify:** the right code logs the student in and opens `/spaces`. The code is sent with the password, which the backend saves at this step. Coming from Sign up or Log in, the page reuses the password just typed: it's held in memory (`pendingPassword` in `src/state/auth.tsx`), never in storage. After a refresh, or from the **verify your email** link, it asks the student to choose one. The email is also kept in `sessionStorage`, so refreshing the page doesn't lose it. A new code can be requested once a minute, the same limit the backend enforces.
  - **Log in:** opens `/spaces`. If the password is right but the email was never verified, it goes to `/verify-email`; use **Resend code** there for a fresh code.
  - **Header:** shows the student's name and **Log out** while logged in.
- **The frontend and backend check the same signup rules** (three CUNY email domains; a name of 1–100 characters; a password of 8+ characters with an uppercase letter, a lowercase letter and a number). The backend is the one that enforces them. If you change a rule, change it in `frontend/src/utils/validation.ts` and `backend/routes/auth.js` together.

### Where the sample data will be replaced

The screens already separate fetching data from showing it, so the sample data can be swapped for real requests in these places:

| In the frontend today | Will be replaced by |
|---|---|
| `MOCK_ROOM_RESULTS` (`src/data/mockRooms.ts`) and `TEMPORARY_BUILDING_OPTIONS` (`src/pages/SpacesPage.tsx`) | `GET /api/rooms` |
| `findSampleAvailability` (`src/data/sampleAvailability.ts`) | An availability endpoint (not built yet) |
| Favorites kept in `StudentWorkflowProvider` (`src/state/studentWorkflow.tsx`) | A favorites API (not built yet) |

---

## Testing

Each part has its own tests. Run them inside that part's folder after `npm install`.

| Part | Command | What it checks | Also needs |
|---|---|---|---|
| Backend | `cd backend && npm test` | The whole account flow and both seed scripts, against a real server and the real database | `backend/.env`, Python 3 |
| Backend unit tests | `cd backend && node --test tests/*.test.js` | Check-ins, study plans, room updates, the login checks, account deletion and the error handler, with stand-in collections | Nothing else: no database |
| Web scraper | `cd web-scraper && npm test` | Reading CUNY's results pages, and the availability engine's rules (times, filters, error codes, the current dataset) | Nothing else: no browser or network |
| Frontend | `cd frontend && npm test` | Form validation, search rules, room cards, result messages, the student workflow, and the sign up, verification and login screens against a fake backend (Vitest and React Testing Library) | Nothing else: it doesn't need the real backend |

### Backend tests in detail

The backend suite starts its own copy of the server on port 3099, so it doesn't conflict with `npm run dev`. It then checks two things:

1. **Accounts.** A new user signs up, gets a code, verifies, logs in, uses the protected routes, and deletes their account. Codes are only printed to the terminal during tests, never emailed. It signs up with one password and verifies with another, then checks that the signup password no longer works. It also checks that wrong passwords for one email are blocked after 10 tries, and that bad input is refused: a non-CUNY email, an email hiding a second address, a verification without a password, a weak password (too short, or missing an uppercase letter, a lowercase letter or a number), a blank or too-long name, a wrong code or password, and a missing token.
2. **Data.** Both seed scripts run twice. Afterwards the database must have exactly one copy of every room and section, and every section must point at a real room.

Each test prints ✓ or ✗. If a test fails, the tests after it in the same group are skipped, and the command exits with an error.

| Command | Does |
|---|---|
| `npm test` | Runs everything |
| `npm test -- --only auth` | Runs one group: `auth` or `seeds` |
| `npm test -- -v` | Also prints the server log and the seed scripts' output |
| `npm test -- --list` | Lists the tests without running them |

The tests use the real database in `.env`. They create one throwaway account (`hssf-test-...@myhunter.cuny.edu`) and delete it at the end, and they reload rooms and sections the same way the seed scripts do.

---

## What's not connected yet

- **Room search still uses sample data.** The frontend shows four sample rooms and a demonstration schedule. [Where the sample data will be replaced](#where-the-sample-data-will-be-replaced) lists the places to change.
- **The backend can't answer "which rooms are free?" yet.** The scraper's [availability engine](#availability-engine) was built for this, but no backend route uses it.
- **Nothing requires a login yet.** Logging in only changes the header. Anyone can still use the search pages.
- **Deployment isn't set up.** The `/api` proxy only exists while `npm run dev` is running. A built site needs either a host that forwards `/api` to the backend, or an API address setting in the frontend plus CORS on the backend.
- **Favorites don't exist in the backend yet.** The frontend keeps favorites only until the page is refreshed.
- **The data runs out on 2026-12-21,** when every Fall 2026 section ends. After that, every room will look free until the next term is scraped.

---

## More documentation

- [web-scraper/docs/availability-engine.md](web-scraper/docs/availability-engine.md): the availability engine's full interface, for building the backend routes
- [frontend/docs/FRONTEND_PROGRESS_REPORT_3.md](frontend/docs/FRONTEND_PROGRESS_REPORT_3.md): what the frontend can do, and where it will connect to the backend
