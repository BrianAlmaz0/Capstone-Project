# Hunter Study Space Finder

Helps Hunter College students find empty classrooms to study in. Class schedules are scraped from CUNY Global Search, and the backend uses them to work out which rooms are free.

## The backend in short

The backend is a Node.js API (Express 5) that stores its data in MongoDB Atlas. It lives in `backend/`.

- **Accounts.** Students sign up with a CUNY email (`@hunter.cuny.edu`, `@myhunter.cuny.edu` or `@login.cuny.edu`) and get a 6-digit code to verify it. After verifying, they log in and get a token. They send that token with requests that need a login.
- **Rooms.** The 214 rooms where Hunter classes meet. They're read-only: the API only lets you look them up.
- **Sections.** The 847 class sections for Fall 2026, with the room, days and times each one meets. They'll be used to tell whether a room is busy. There's no API for them yet.

Rooms and sections aren't typed in by hand. Seed scripts load them from the scraper's JSON files.

```
backend/
├── server.js            starts the API
├── routes/              the API endpoints: auth, rooms, users
├── middleware/          the login check for protected routes
├── services/email.js    sends verification codes (prints them to the terminal for now)
├── scripts/             seed scripts that load rooms and sections into the database
└── tests/               end-to-end test suite
test_data/               the scraper's JSON files the seed scripts read
```

### Endpoints

| Endpoint | What it does | Login needed |
|---|---|---|
| `POST /api/auth/signup` | Create an account `{name, email, password}` and send a code | No |
| `POST /api/auth/verify-email` | Check the code `{email, code}` and log in | No |
| `POST /api/auth/resend-code` | Send a new code `{email}` | No |
| `POST /api/auth/login` | Log in `{email, password}` and get a token | No |
| `GET /api/auth/me` | Get the logged-in user | Yes |
| `GET /api/users/me` | Get your profile | Yes |
| `PATCH /api/users/me` | Change your name `{name}` | Yes |
| `DELETE /api/users/me` | Delete your account `{password}` | Yes |
| `GET /api/rooms` | List rooms; filter with `?building=` and `?floor=` | No |
| `GET /api/rooms/:id` | Get one room, e.g. `/api/rooms/west-bldg-w503` | No |

Routes that need a login expect the header `Authorization: Bearer <token>`.

## Running it

### What you need

- **Node.js 22.9 or newer.** The project is developed on Node 26.
- **Python 3.** Only the tests need it.
- **A MongoDB Atlas connection string.** Ask the team for it.
- **The scraper's data in `test_data/`.** This folder is in `.gitignore`. Copy the three files from the `web-scraper` branch's `data/` folder:

  ```
  test_data/hunter-all-subjects-schedule.json
  test_data/hunter-room-inventory.json
  test_data/scrape-summary.json
  ```

### Setup

1. Create `backend/.env` with these two settings. Never commit this file.

   ```
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/<database-name>
   JWT_SECRET=<any long random string>
   ```

   The database name has to be in the URI, after the last `/`. If the password contains `@`, write it as `%40`. The server refuses to start if either setting is missing.

2. Install the packages and load the data:

   ```
   cd backend
   npm install
   npm run seed:rooms        # run this first: sections need the rooms
   npm run seed:sections
   ```

   Both seed scripts are safe to run again. They replace the old data instead of adding a second copy.

3. Start the server:

   ```
   npm run dev               # restarts itself when you save a file
   ```

   The API runs at `http://localhost:3001`. Stop it with **Ctrl+C**. Ctrl+Z only pauses it and keeps the port busy.

### Trying it by hand

Email isn't connected yet. The verification code is printed in the terminal where the server is running.

```
# Sign up, then copy the code from the server terminal
curl -X POST localhost:3001/api/auth/signup -H "Content-Type: application/json" \
  -d '{"name":"You","email":"you@myhunter.cuny.edu","password":"hunter1234"}'

curl -X POST localhost:3001/api/auth/verify-email -H "Content-Type: application/json" \
  -d '{"email":"you@myhunter.cuny.edu","code":"PASTE_CODE"}'

# Rooms
curl "localhost:3001/api/rooms?building=West%20Building&floor=5"
```

## Testing it

```
cd backend
npm test
```

The test suite starts its own copy of the server on port 3099, so it doesn't conflict with `npm run dev`. It then checks two things:

1. **Accounts.** A new user signs up, gets a code, verifies, logs in, uses the protected routes, and deletes their account. It also checks that bad input is refused: a non-CUNY email, a short password, a wrong code or password, and a missing token.
2. **Data.** Both seed scripts run twice. Afterwards the database must have exactly one copy of every room and section, and every section must point at a real room.

Each test prints ✓ or ✗. If a test fails, the tests after it in the same group are skipped, and the command exits with an error.

| Command | Does |
|---|---|
| `npm test` | Runs everything |
| `npm test -- --only auth` | Runs one group: `auth` or `seeds` |
| `npm test -- -v` | Also prints the server log and the seed scripts' output |
| `npm test -- --list` | Lists the tests without running them |

The tests use the real database in `.env`. They create one throwaway account (`hssf-test-...@myhunter.cuny.edu`) and delete it at the end, and they reload rooms and sections the same way the seed scripts do.
