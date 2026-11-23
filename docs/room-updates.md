# Room Updates

Restart the backend and open any room's **Room updates** link. The discussion appears beside room details on desktop and below them on mobile. No additional packages or data seeding are needed; server startup creates the collections and indexes.

Anyone can read posts. Logged-in students can post up to 500 characters in General, Locked, Event, or Tutoring, optionally with an end time; like/unlike; and edit/delete their own posts. Ended posts remain visible as history. The default filter is Today in America/New_York, sorted newest first. Past week uses the preceding seven days. Most liked breaks ties by newest. Load more fetches 20 posts at a time. Refresh retrieves new posts and counts. Likes indicate usefulness, not confirmed room occupancy, and updates do not change scheduled availability.

## Administration setup

The app has `student` and `admin` roles. After the first administrator creates and verifies an account, grant access from `backend/` with `npm run admin:grant -- person@myhunter.cuny.edu`. Use `npm run admin:revoke -- person@myhunter.cuny.edu` to remove access; the final administrator cannot be revoked.

Administrators use `/admin/reports` to review pending and resolved reports, remove reported posts, or dismiss reports with a required resolution reason. Removing a post hides it from public listings. Each decision is written to the administrative audit log. Your team must still assign someone to monitor the queue; notifications are not included.

## API

- `GET /api/discussions/room/:roomId?sort=recent|likes&period=today|week|all&offset=0`: public list; optionally send a Bearer token for owner/like flags.
- `POST /api/discussions/room/:roomId`: `{ category, text, relevantUntil: ISO timestamp | null }`.
- `PATCH /api/discussions/post/:postId`: replace the post content (owner only).
- `DELETE /api/discussions/post/:postId`: soft delete (owner or admin).
- `PUT /api/discussions/post/:postId/like` and `DELETE .../like`: idempotent like/unlike.
- `POST /api/discussions/post/:postId/report`: `{ reason }`, up to 300 characters.
- `GET /api/admin/reports`: paginated administrative report queue.
- `PATCH /api/admin/reports/:reportId`: dismiss or remove with a resolution reason.

Writes require the existing Bearer token. Unique `(postId, userId)` indexes prevent duplicate likes and reports. Posts are limited to three per minute per user; other discussion mutations to 30 per minute. Limits are in memory per server process, consistent with the existing auth limits. Public responses omit emails, author account IDs, and liker/reporter identities. Text is rendered as plain text by React.

## Testing

Run `npm run test:unit` in backend (room updates are in `tests/discussions.test.js`) and `npm test` / `npm run build` in frontend. Backend automated tests use collection stubs, not a live MongoDB server.

For a manual two-account check, sign in using separate browser profiles. Post a locked-room notice in one, refresh that room's discussion in the other, and like it. Confirm the count changes on refresh and toggles back when unliked. Verify the second account has no edit/delete buttons. Submit a report from the student account, then use `/admin/reports` from an administrator account to remove or dismiss it with a reason.
