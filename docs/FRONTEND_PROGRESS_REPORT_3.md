# Frontend progress report 3

Hunter Study Space Finder frontend, branch `Frontend`. This report covers the student workflow built after the previous presentation's login, signup, email-verification, and building-and-time search screens.

Availability shown in the app is a fixed demonstration schedule for four sample rooms. It is a frontend fixture. It is not an official Hunter College schedule, and it is not a live result from Brian's availability engine.

## A. Completed this week

- Room details for a selected sample room, including building, floor, room number, and optional capacity and features.
- Session favorites. A student can save or remove a room from a result card, the details page, or the Saved spaces page. The list lasts for the current browser visit.
- Day, time, and floor on the search form. The submitted search is kept while the student opens a room and returns, including from Saved spaces.
- Availability on result cards and the details page: status, remaining time when the fixture includes it, and the next class when the fixture includes it.
- Validation messages for login, signup, password confirmation, the verification code, and building, day, time, and floor.
- Separate result messages for a building with no sample rooms, a floor with no matching rooms, and a failed room request. The search page does not pretend a request failed, because no request is sent.
- Responsive layout adjustments for the app header, result cards, room headings, and the details back link.
- Automated frontend tests for validation, search classification, availability text, room cards, result states, and the student workflow.

## B. Technical improvements

Search criteria and favorite room ids live in one React context, `StudentWorkflowProvider`, mounted in `src/main.tsx`. Changing the building, day, time, or floor clears the submitted result set so the cards cannot show a previous search. Changing the building also clears the floor. Favorites are a list of room ids in that same context. Refreshing the page clears them. They are not written to `localStorage`, and they are not stored on an account.

Room identity and availability are separate types. `RoomResult` describes the room. `RoomAvailability` describes one room at one day and time, with optional duration and an optional next class. `AvailabilitySummary` and `RoomCard` only render the display value they are given. They do not import the sample fixture. `SpacesPage`, `RoomDetailsPage`, and `FavoritesPage` perform the lookup and pass the result in.

Search rules are in `src/utils/search.ts`. Building, day, and time are required. Floor is optional, and a selected floor must be one listed for that building. Auth rules are in `src/utils/validation.ts`. Signup still requires a Hunter student email and the existing password rules. Login checks that the email is a valid address and that a password was entered. Login does not require the Hunter domain.

The result list is classified before it renders: rooms ready to show, no rooms on the selected floor, a building with no sample rooms, or a failed request. The failed-request view is covered by tests and does not substitute sample rooms.

Tests use Vitest and React Testing Library. The current run is 6 files and 24 tests. `npm run build` runs `tsc -b` before the production bundle. There is no lint script in this project.

## C. Current frontend capabilities

A student can:

- Open login, signup, and email verification, and see specific validation messages.
- Leave login through **Browse spaces** without an account. Login does not start a session.
- Choose North Building, West Building, or Thomas Hunter Hall, a day (Monday or Wednesday), a time, and an optional floor.
- See the sample rooms that match that building and floor.
- Read a demonstration availability line for the selected day and time, or the message that no schedule is listed for that slot.
- Open a room and read its listed facts and the same availability section.
- Save the room for this visit and review it under **Saved spaces**.
- Return to **Find a Space** with the building, floor, day, time, and results still filled in.

The sample set is four rooms: N-201 and N-205 in North Building, and W-304 and W-310 in West Building. Thomas Hunter Hall is in the building list and has no sample rooms. Demonstration times with records are 9:00 AM, 2:00 PM, and 4:00 PM on Monday and Wednesday. Other times show that no schedule is listed.

## D. Integration readiness

The screens that will eventually call Mario's APIs and Brian's availability data already have a boundary between retrieval and presentation.

- Room cards and the details availability section accept a `RoomAvailability` value. A later client can map Brian's result for the selected room, day, and time into that type and pass it to the same components. Missing fields stay omitted. A null next class stays an explicit "no later class" line. The components do not calculate free windows.
- `findSampleAvailability` in `src/data/sampleAvailability.ts` is the only demonstration lookup. Replacing that call is the availability integration point. The fixture must not be used as a fallback when a live request fails. `RoomResults` already has a failed-request message for that case.
- `MOCK_ROOM_RESULTS` and `TEMPORARY_BUILDING_OPTIONS` are the room-list and building-list integration points for the catalog Mario's API will provide.
- Login, signup, and verification validate input locally and stop before any account action. Their submit handlers are the place a later auth client can send Mario's requests. They do not navigate as if login succeeded.
- Favorites are ids in `StudentWorkflowProvider`. A later account API can load and save that list. The buttons already toggle by room id.

No API paths were added in this phase. Existing request shapes were left unchanged because the frontend does not call the backend yet.

## E. Remaining work

These steps need backend services:

- Signing in and creating a session.
- Creating an account and sending a verification email.
- Checking a verification code.
- Loading the real building and room catalog.
- Loading live availability for a selected day and time.
- Storing favorites on an account so they survive refresh.

Unresolved frontend work after those contracts exist:

- Replace the temporary building list, sample rooms, and `findSampleAvailability` calls with the real clients.
- Keep the failed-request message when a live room or availability request fails.
- Update `README.md`. It still describes the routes as placeholders and does not mention the search, details, or favorites screens.

The floor-with-no-match message is implemented and tested. Every floor currently offered in the sample dropdown has at least one sample room, so that message is not reachable from the building list alone.

## F. Suggested presentation slides

### Slide 1 — Student path through the frontend

- Login and signup validate input and state that no account request is sent.
- **Browse spaces** opens search without a session.
- Search keeps building, day, time, and floor through room details and Saved spaces.

Screenshot: the search form filled with North Building, Floor 2, Monday, and 2:00 PM, with the N-201 result under it.

Speaker notes: Start from the login screen, show the development-only message, then use Browse spaces. Say that this is the supported way into the app until authentication is connected.

### Slide 2 — Room details and demonstration availability

- Cards and details show Available, Unavailable, or No schedule for the selected day and time.
- When the fixture includes them, the screen shows remaining time and the next class.
- The page states that the schedule is a demonstration fixture.

Screenshot: the N-201 details page showing Floor 2, capacity 30, 1 hour 30 minutes, and next class 4:00 PM.

Speaker notes: Say clearly that these times are sample records for the presentation. Do not describe them as live classroom schedules.

### Slide 3 — Ready for team integration

- Room facts and availability are separate.
- Cards render the availability value they are given.
- Sample lookup is isolated from the components Mario's and Brian's data will feed.
- A failed request view exists so sample rooms are not substituted later.

Screenshot: Saved spaces, including the sentence that saved rooms last for the current visit.

Speaker notes: Favorites are browser-session state. Point to the lookup functions as the seams for the catalog API and the availability engine.

### Slide 4 — What still needs the backend

- Account creation, login, and email verification.
- The real room catalog.
- Live availability.
- Favorites stored on an account.

Screenshot: the login status line, "Development only: authentication is not connected. No login request was sent."

Speaker notes: The demo that follows uses the local sample path. End by naming the four integration points above.

## G. Live demo instructions

Run the app from `Capstone-Project` with `npm run dev` and open the local URL. Use a desktop window, then narrow it once if you want to show the stacked header and single-column form.

1. Open the app. It lands on Log in.
2. Submit the empty login form and read the email and password messages. Enter `student@myhunter.cuny.edu` and `Secret123`, then submit. Stay on Log in and read the development-only status. No session starts.
3. Open Sign up. Submit once empty. Then enter `student@myhunter.cuny.edu`, `Secret123`, and the same confirmation. Continue to Verify your email and show that the address is displayed and that no account or email was created. A six-digit code can be entered; verification is not connected. Use Back to Sign Up or Log in to leave.
4. From Log in, choose **Browse spaces**.
5. Select North Building, Floor 2, Monday, and 2:00 PM.
6. Choose **Find Available Spaces**.
7. Read the result: one sample space, N-201, Available, Floor 2, 1 hour 30 minutes, next class 4:00 PM.
8. Open that room. Show building, floor, room number, capacity, features, and the availability section with the demonstration note.
9. Choose **Save**.
10. Open **Saved spaces**. N-201 is listed with the Monday 2:00 PM demonstration availability, and the page says the save lasts for this visit.
11. Open **Find a Space**. The building, floor, day, time, and N-201 result are still there.

Optional second search, if there is time: change the time to 10:30 AM and submit. The North Building rooms show No schedule. Then search Thomas Hunter Hall on Monday at 2:00 PM. The page says room data is unavailable for that building and that the search itself did not fail.

Do not refresh during the favorites portion. A refresh clears the in-memory search and saved rooms.
