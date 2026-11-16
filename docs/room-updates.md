# Room Updates

Restart the backend and open any room's **Room updates** link. The discussion appears beside room details on desktop and below them on mobile. No additional packages or data seeding are needed; server startup creates the collections and indexes.

Anyone can read posts. Logged-in students can post up to 500 characters in General, Locked, Event, or Tutoring, optionally with an end time; like/unlike; and edit/delete their own posts. Ended posts remain visible as history. The default filter is Today in America/New_York, sorted newest first. Past week uses the preceding seven days. Most liked breaks ties by newest. Load more fetches 20 posts at a time. Refresh retrieves new posts and counts. Likes indicate usefulness, not confirmed room occupancy, and updates do not change scheduled availability.

## Moderation setup

Set `MODERATOR_EMAILS` in `backend/.env` to a comma-separated list of actual team moderator account emails, then restart the backend. Do not add this setting to frontend environment files. Matching uses the email in the verified login token, not request body input. The check lives in `backend/middleware/requireModerator.js`, and the same moderators will be the admins for the planned admin view of check-in data.

Moderators see **Review reports (all rooms)** at the bottom of any room's discussion. They can review up to 100 pending reports, remove reported posts, or dismiss reports. Removing a post hides it from public listings; reports remain for review. A deleted post records who deleted it (`deletedBy`), and a resolved report records its `outcome`: `removed` if someone other than the author deleted the post, otherwise `dismissed`. Posts and reports from before this change are not backfilled. Refreshing the report list loads remaining reports. Report buttons are enabled only after at least one moderator is configured, so reports are not sent to an unconfigured queue. Your team must assign someone to monitor this queue; notifications are not included.

## API

- `GET /api/discussions/room/:roomId?sort=recent|likes&period=today|week|all&offset=0`: public list; optionally send a Bearer token for owner/like flags.
- `POST /api/discussions/room/:roomId`: `{ category, text, relevantUntil: ISO timestamp | null }`.
- `PATCH /api/discussions/post/:postId`: replace the post content (owner only).
- `DELETE /api/discussions/post/:postId`: soft delete (owner or moderator); records `deletedBy`.
- `PUT /api/discussions/post/:postId/like` and `DELETE .../like`: idempotent like/unlike.
- `POST /api/discussions/post/:postId/report`: `{ reason }`, up to 300 characters.
- `GET /api/discussions/moderation`: moderator report queue.
- `PATCH /api/discussions/moderation/:reportId`: mark reviewed; records `outcome` (`removed` or `dismissed`).

Writes require the existing Bearer token. Unique `(postId, userId)` indexes prevent duplicate likes and reports. Posts are limited to three per minute per user; other discussion mutations to 30 per minute. Limits are in memory per server process, consistent with the existing auth limits. Public responses omit emails, author account IDs, and liker/reporter identities. Text is rendered as plain text by React.

## Testing

Run `npm run test:unit` in backend (room updates are in `tests/discussions.test.js`) and `npm test` / `npm run build` in frontend. Backend automated tests use collection stubs, not a live MongoDB server.

For a manual two-account check, sign in using separate browser profiles. Post a locked-room notice in one, refresh that room's discussion in the other, and like it. Confirm the count changes on refresh and toggles back when unliked. Verify the second account has no edit/delete buttons. Change sorting and date filters; add a temporary post and check its Ended label after the end time (refresh to update). Configure a moderator, submit a report from the other account, and use Review reports to remove or dismiss it.
