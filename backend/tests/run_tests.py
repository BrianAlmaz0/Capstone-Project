#!/usr/bin/env python3
"""End-to-end tests for the Hunter Study Space Finder backend.

Starts the real server on a spare port, signs up a throwaway user, reads the
verification code from the server's console output, verifies and logs in, then
runs both seed scripts twice and checks the database has no duplicates.

Usage (from backend/):
    npm test                         # everything
    npm test -- --only auth          # one suite: auth, seeds or features
    npm test -- -v                   # also print the server log and seed output
    npm test -- --list               # list the tests without running them

Needs Node and backend/.env (the same settings `npm run dev` uses). Only the
Python standard library is used, so there is nothing to install.

It runs against the real database: it creates three test accounts
(hssf-test-<random>@myhunter.cuny.edu) and deletes them at the end, and it
reloads rooms and sections from web-scraper/data/, the same as running the seeds by hand.
"""

import argparse
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

BACKEND = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND.parent / "web-scraper" / "data"  # the scraper's output, which the seed scripts load

# Must match TEST_EMAIL_RE in db_inspect.mjs, which deletes these accounts afterwards
TEST_EMAIL_PREFIX = "hssf-test-"
TEST_PASSWORD = "Test-password-1234"
# The test signs up with this password but verifies with TEST_PASSWORD, the way an email's real
# owner would after someone else signed up with their address first
SIGNUP_PASSWORD = "Signup-password-1234"
LOGIN_FAILURES_ALLOWED = 10  # must match LIMITS.loginPerEmail in middleware/rateLimit.js

SERVER_START_TIMEOUT = 20  # seconds
CODE_TIMEOUT = 5  # seconds to wait for the verification code to be printed

NEW_YORK = ZoneInfo("America/New_York")  # check-in and plan hours are New York time
PLAN_ROOMS_TO_TRY = 25  # how many rooms to search for a free slot to plan
PLAN_DAYS_AHEAD = (1, 2, 3, 4, 5, 6)  # plans may start within the next 7 calendar days
PLAN_TIMES = ("09:00", "11:30", "14:00", "16:30", "19:00")
PLAN_MINUTES = 15  # the shortest plan allowed
FEATURE_FULL_NAME = "Feature Tester"  # the second account's name, which must not outlive it
DELETED_AUTHOR = "Deleted student"  # what an anonymized post shows as its author


# Output ----------------------------------------------------------------------


class Style:
    """ANSI colors, switched off when output isn't a terminal or NO_COLOR is set."""

    on = sys.stdout.isatty() and "NO_COLOR" not in os.environ

    @classmethod
    def wrap(cls, code, text):
        return f"\033[{code}m{text}\033[0m" if cls.on else text

    bold = classmethod(lambda cls, t: cls.wrap("1", t))
    dim = classmethod(lambda cls, t: cls.wrap("2", t))
    red = classmethod(lambda cls, t: cls.wrap("31", t))
    green = classmethod(lambda cls, t: cls.wrap("32", t))
    yellow = classmethod(lambda cls, t: cls.wrap("33", t))
    cyan = classmethod(lambda cls, t: cls.wrap("36", t))


def format_duration(seconds):
    return f"{seconds * 1000:.0f} ms" if seconds < 1 else f"{seconds:.1f} s"


# Test registry ---------------------------------------------------------------


class TestFailure(Exception):
    pass


def check(condition, message):
    if not condition:
        raise TestFailure(message)


SUITES = {}  # name -> {"title": str, "tests": [(description, fn)]}


def suite(name, title):
    SUITES[name] = {"title": title, "tests": []}

    def test(description):
        def register(fn):
            SUITES[name]["tests"].append((description, fn))
            return fn

        return register

    return test


# Server and commands ---------------------------------------------------------


class Server:
    """Runs backend/server.js and collects everything it prints."""

    def __init__(self, port, admin_email=""):
        self.port = port
        self.admin_email = admin_email
        self.base_url = f"http://localhost:{port}"
        self.lines = []
        self._changed = threading.Condition()
        self._process = None

    def start(self):
        with socket.socket() as sock:
            if sock.connect_ex(("localhost", self.port)) == 0:
                raise RuntimeError(f"port {self.port} is already in use (pick another with --port)")

        self._process = subprocess.Popen(
            ["node", "--env-file-if-exists=.env", "server.js"],
            cwd=BACKEND,
            # Console email: test accounts are fake addresses, so real emails would only bounce.
            # These override .env, because Node never replaces variables that are already set.
            env={
                **os.environ,
                "PORT": str(self.port),
                "EMAIL_PROVIDER": "console",
            },
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        threading.Thread(target=self._read_output, daemon=True).start()
        if not self.wait_for(r"Server running", SERVER_START_TIMEOUT):
            self.stop()
            raise RuntimeError("server didn't start:\n" + self.log(indent="    "))

    def _read_output(self):
        for line in self._process.stdout:
            with self._changed:
                self.lines.append(line.rstrip("\n"))
                self._changed.notify_all()

    def wait_for(self, pattern, timeout):
        """Waits until the server prints a line matching pattern. Returns the match, or None."""
        regex = re.compile(pattern)
        deadline = time.monotonic() + timeout
        checked = 0
        with self._changed:
            while True:
                for line in self.lines[checked:]:
                    if match := regex.search(line):
                        return match
                checked = len(self.lines)
                remaining = deadline - time.monotonic()
                if remaining <= 0 or self._process.poll() is not None:
                    return None
                self._changed.wait(remaining)

    def log(self, indent=""):
        return "\n".join(indent + line for line in self.lines) or indent + "(no output)"

    def stop(self):
        if self._process and self._process.poll() is None:
            self._process.terminate()
            try:
                self._process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._process.kill()


def http(ctx, method, path, body=None, token=None):
    """Sends a request to the test server. Returns (status, parsed JSON body or None)."""
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(ctx.server.base_url + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            status, raw = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read()
    return status, json.loads(raw) if raw else None


def expect_status(response, expected, what):
    status, body = response
    check(status == expected, f"{what}: expected HTTP {expected}, got {status} {json.dumps(body)}")
    return body


def run_node(ctx, *args):
    """Runs a command in backend/ and returns its output. Fails the test if it exits non-zero."""
    result = subprocess.run(args, cwd=BACKEND, capture_output=True, text=True, timeout=120)
    output = (result.stdout + result.stderr).strip()
    if ctx.verbose:
        ctx.command_logs.append((" ".join(args), output))
    check(result.returncode == 0, f"`{' '.join(args)}` exited with {result.returncode}:\n{output}")
    return output


def run_seed(ctx, name):
    output = run_node(ctx, "npm", "run", "--silent", name)
    return output.splitlines()[-1] if output else ""


def db_stats(ctx):
    return json.loads(run_node(ctx, "node", "--env-file-if-exists=.env", "tests/db_inspect.mjs", "stats"))


def delete_test_users():
    result = subprocess.run(
        ["node", "--env-file-if-exists=.env", "tests/db_inspect.mjs", "delete-test-users"],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=60,
    )
    if result.returncode != 0:
        return None
    return json.loads(result.stdout)["deleted"]


def purge_test_data(kind, owner_id):
    """Hard-deletes the data of one test account. Returns the counts, or None if it failed."""
    try:
        result = subprocess.run(
            ["node", "--env-file-if-exists=.env", "tests/db_inspect.mjs", "purge-test-data",
             kind, owner_id],
            cwd=BACKEND,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if result.returncode != 0:
            return None
        return json.loads(result.stdout)["purged"]
    except Exception:  # keep going, so the summary is still printed
        return None


def checkin_log_rows(user_id):
    """Reads the check-in log rows of a test account through db_inspect. Returns a list."""
    result = subprocess.run(
        ["node", "--env-file-if-exists=.env", "tests/db_inspect.mjs", "checkin-log", "user",
         user_id],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=60,
    )
    check(result.returncode == 0, f"checkin-log failed: {result.stderr.strip()}")
    return json.loads(result.stdout)["rows"]


# Suite: auth -----------------------------------------------------------------

auth = suite("auth", "Accounts: sign up, verify, log in")


@auth("server is up")
def _(ctx):
    expect_status(http(ctx, "GET", "/"), 200, "GET /")
    return ctx.server.base_url


@auth("signup refuses a non-CUNY email")
def _(ctx):
    body = {"name": "Test", "email": "someone@gmail.com", "password": TEST_PASSWORD}
    expect_status(http(ctx, "POST", "/api/auth/signup", body), 400, "signup with gmail.com")


@auth("signup refuses an email that hides a second address")
def _(ctx):
    for email in (
        "someone@gmail.com, x@myhunter.cuny.edu",
        "someone@gmail.com x@myhunter.cuny.edu",
        "someone@gmail.com;x@myhunter.cuny.edu",
        '"someone@gmail.com"@myhunter.cuny.edu',
        "<someone@gmail.com>x@myhunter.cuny.edu",
    ):
        body = {"name": "Test", "email": email, "password": TEST_PASSWORD}
        expect_status(http(ctx, "POST", "/api/auth/signup", body), 400, f"signup with {email!r}")


@auth("signup refuses a password shorter than 8 characters")
def _(ctx):
    body = {"name": "Test", "email": ctx.email, "password": "short"}
    expect_status(http(ctx, "POST", "/api/auth/signup", body), 400, "signup with a 5-character password")


@auth("signup refuses a password missing an uppercase letter, a lowercase letter or a number")
def _(ctx):
    for password in ("lowercase-only-123", "UPPERCASE-ONLY-123", "No-numbers-here"):
        body = {"name": "Test", "email": ctx.email, "password": password}
        expect_status(http(ctx, "POST", "/api/auth/signup", body), 400, f"signup with password {password!r}")


@auth("signup refuses a blank name or one over 100 characters")
def _(ctx):
    for name in ("   ", "x" * 101):
        body = {"name": name, "email": ctx.email, "password": TEST_PASSWORD}
        expect_status(http(ctx, "POST", "/api/auth/signup", body), 400, f"signup with a {len(name)}-character name")


@auth("signup creates an unverified account")
def _(ctx):
    body = {"name": "  Test User  ", "email": ctx.email, "password": SIGNUP_PASSWORD}
    reply = expect_status(http(ctx, "POST", "/api/auth/signup", body), 201, "signup")
    check(reply.get("email") == ctx.email, f"signup returned email {reply.get('email')!r}")
    check(reply.get("emailSent") is True, "signup says the verification email wasn't sent")
    return ctx.email


@auth("signing up again with the same email is refused")
def _(ctx):
    body = {"name": "Someone Else", "email": ctx.email, "password": "Another-password-1"}
    expect_status(http(ctx, "POST", "/api/auth/signup", body), 409, "second signup")


@auth("login before verifying asks for verification")
def _(ctx):
    body = {"email": ctx.email, "password": SIGNUP_PASSWORD}
    reply = expect_status(http(ctx, "POST", "/api/auth/login", body), 403, "login before verifying")
    check(reply.get("needsVerification") is True, "reply is missing needsVerification: true")


@auth("a 6-digit verification code is sent")
def _(ctx):
    match = ctx.server.wait_for(rf"Verification code for {re.escape(ctx.email)}: (\d{{6}})\b", CODE_TIMEOUT)
    check(match, f"no code for {ctx.email} appeared in the server output")
    ctx.code = match.group(1)
    return f"code {ctx.code} (console mode)"


@auth("a wrong code is refused")
def _(ctx):
    wrong = f"{(int(ctx.code) + 1) % 1_000_000:06d}"
    body = {"email": ctx.email, "code": wrong, "password": TEST_PASSWORD}
    expect_status(http(ctx, "POST", "/api/auth/verify-email", body), 400, "verify with a wrong code")


@auth("verifying needs a password, and refuses a weak one")
def _(ctx):
    no_password = {"email": ctx.email, "code": ctx.code}
    expect_status(http(ctx, "POST", "/api/auth/verify-email", no_password), 400, "verify without a password")
    weak = {"email": ctx.email, "code": ctx.code, "password": "weak"}
    expect_status(http(ctx, "POST", "/api/auth/verify-email", weak), 400, "verify with a weak password")


@auth("the right code verifies the account and logs in")
def _(ctx):
    body = {"email": ctx.email, "code": ctx.code, "password": TEST_PASSWORD}
    reply = expect_status(http(ctx, "POST", "/api/auth/verify-email", body), 200, "verify")
    check(reply.get("token"), "verify didn't return a token")
    check(reply.get("user", {}).get("email") == ctx.email, "verify returned the wrong user")


@auth("the code can't be used twice")
def _(ctx):
    body = {"email": ctx.email, "code": ctx.code, "password": TEST_PASSWORD}
    expect_status(http(ctx, "POST", "/api/auth/verify-email", body), 400, "verify a second time")


@auth("the password from signup no longer works once someone verifies with another")
def _(ctx):
    body = {"email": ctx.email, "password": SIGNUP_PASSWORD}
    expect_status(http(ctx, "POST", "/api/auth/login", body), 401, "login with the signup password")


@auth("login with the wrong password is refused")
def _(ctx):
    body = {"email": ctx.email, "password": "not-the-password"}
    expect_status(http(ctx, "POST", "/api/auth/login", body), 401, "login with a wrong password")


@auth("login with the right password returns a token")
def _(ctx):
    body = {"email": ctx.email, "password": TEST_PASSWORD}
    reply = expect_status(http(ctx, "POST", "/api/auth/login", body), 200, "login")
    check(reply.get("token"), "login didn't return a token")
    ctx.token = reply["token"]


@auth("the token identifies the user (GET /api/auth/me)")
def _(ctx):
    reply = expect_status(http(ctx, "GET", "/api/auth/me", token=ctx.token), 200, "GET /api/auth/me")
    check(reply.get("email") == ctx.email, f"/me returned {reply.get('email')!r}")
    check("passwordHash" not in reply, "/me leaked passwordHash")


@auth("account routes refuse requests without a valid token")
def _(ctx):
    expect_status(http(ctx, "GET", "/api/users/me"), 401, "GET /api/users/me with no token")
    expect_status(http(ctx, "GET", "/api/users/me", token="not-a-real-token"), 401, "GET /api/users/me with a bad token")


@auth("the signup name was saved without extra spaces")
def _(ctx):
    reply = expect_status(http(ctx, "GET", "/api/users/me", token=ctx.token), 200, "GET /api/users/me")
    check(reply.get("name") == "Test User", f"name is {reply.get('name')!r}")


@auth("a user can rename themselves")
def _(ctx):
    body = {"name": "Renamed Test User"}
    reply = expect_status(http(ctx, "PATCH", "/api/users/me", body, ctx.token), 200, "PATCH /api/users/me")
    check(reply.get("name") == "Renamed Test User", f"name is {reply.get('name')!r}")


@auth("deleting the account needs the password")
def _(ctx):
    wrong = {"password": "not-the-password"}
    expect_status(http(ctx, "DELETE", "/api/users/me", wrong, ctx.token), 401, "delete with a wrong password")
    right = {"password": TEST_PASSWORD}
    expect_status(http(ctx, "DELETE", "/api/users/me", right, ctx.token), 204, "delete with the password")
    login = {"email": ctx.email, "password": TEST_PASSWORD}
    expect_status(http(ctx, "POST", "/api/auth/login", login), 401, "login after deleting")


@auth("repeated wrong passwords for one email are rate limited")
def _(ctx):
    # A separate address, so the limit can't affect the other tests' account
    body = {"email": f"{TEST_EMAIL_PREFIX}{secrets.token_hex(4)}@myhunter.cuny.edu", "password": "Wrong-password-1"}
    for attempt in range(LOGIN_FAILURES_ALLOWED):
        expect_status(http(ctx, "POST", "/api/auth/login", body), 401, f"wrong password #{attempt + 1}")
    reply = expect_status(http(ctx, "POST", "/api/auth/login", body), 429, "one wrong password too many")
    check("Try again" in reply.get("error", ""), f"429 reply has no usable error: {json.dumps(reply)}")
    return f"429 after {LOGIN_FAILURES_ALLOWED} wrong passwords"


# Suite: seeds ----------------------------------------------------------------

seeds = suite("seeds", "Data: both seed scripts run twice with no duplicates")


@seeds("seed:rooms runs")
def _(ctx):
    return run_seed(ctx, "seed:rooms")


@seeds("seed:rooms runs a second time without adding rooms")
def _(ctx):
    line = run_seed(ctx, "seed:rooms")
    check(" 0 added" in line, f"second run changed the room list: {line}")
    return line


@seeds("rooms: exactly one per room in the file")
def _(ctx):
    rooms = db_stats(ctx)["rooms"]
    expected = len(ctx.room_records)
    check(rooms["count"] == expected, f"{rooms['count']} rooms in the database, {expected} in the file")
    check(rooms["distinctRoomStrings"] == rooms["count"], "two rooms share the same room string")
    check(rooms["oldFormat"] == 0, f"{rooms['oldFormat']} old-format rooms are still in the database")
    return f"{rooms['count']} rooms, all unique"


@seeds("GET /api/rooms lists every room once")
def _(ctx):
    rooms = expect_status(http(ctx, "GET", "/api/rooms"), 200, "GET /api/rooms")
    ids = [room["_id"] for room in rooms]
    check(len(ids) == len(ctx.room_records), f"API returned {len(ids)} rooms, file has {len(ctx.room_records)}")
    check(len(set(ids)) == len(ids), "API returned the same room more than once")
    return f"{len(ids)} rooms"


@seeds("seed:sections runs")
def _(ctx):
    return run_seed(ctx, "seed:sections")


@seeds("seed:sections runs a second time, replacing instead of adding")
def _(ctx):
    line = run_node(ctx, "npm", "run", "--silent", "seed:sections")
    # One output line per term in the file
    for term in ctx.terms:
        expected = sum(1 for record in ctx.section_records if record["term"] == term)
        check(
            f"Sections ({term}): {expected} in file, {expected} old removed, {expected} added" in line,
            f"expected {expected} removed and {expected} added for {term}: {line}",
        )
    return line


@seeds("sections: same count as the file after two runs")
def _(ctx):
    sections = db_stats(ctx)["sections"]
    ctx.section_stats = sections
    expected = len(ctx.section_records)
    check(sections["count"] == expected, f"{sections['count']} sections in the database, {expected} in the file")
    check(
        sorted(sections["terms"]) == sorted(ctx.terms),
        f"terms in the database: {sections['terms']}, expected {ctx.terms!r}",
    )
    return f"{sections['count']} sections, terms {', '.join(ctx.terms)}"


@seeds("sections: seeding added no duplicates")
def _(ctx):
    in_db = ctx.section_stats["duplicateGroups"]
    in_file = ctx.file_duplicate_groups
    check(in_db == in_file, f"{in_db} groups of identical sections in the database, {in_file} in the file")
    # The source file itself repeats some records (cross-listed courses with no classNumber yet)
    return f"none added; {in_file} identical groups come from the source file" if in_file else "none"


@seeds("every section points at a real room")
def _(ctx):
    orphans = ctx.section_stats["orphans"]
    check(orphans == 0, f"{orphans} roomId values don't match any room")


# Suite: features -------------------------------------------------------------

CHECKIN = "/api/checkins/mine"
PLANS = "/api/plans/mine"

features = suite("features", "Features: check-ins, plans, room updates, account cleanup")


def call(ctx, method, path, expected, what, body=None, token=None):
    """Sends a request and fails the test unless it gets the expected status. Returns the body."""
    return expect_status(http(ctx, method, path, body, token), expected, what)


def create_account(ctx, name, email):
    """Signs up, verifies and logs in a throwaway account, the way the auth suite does.
    Returns the verify reply (token and user)."""
    body = {"name": name, "email": email, "password": TEST_PASSWORD}
    call(ctx, "POST", "/api/auth/signup", 201, "signup", body)
    pattern = rf"Verification code for {re.escape(email)}: (\d{{6}})\b"
    match = ctx.server.wait_for(pattern, CODE_TIMEOUT)
    check(match, f"no code for {email} appeared in the server output")
    verify = {"email": email, "code": match.group(1), "password": TEST_PASSWORD}
    reply = call(ctx, "POST", "/api/auth/verify-email", 200, "verify", verify)
    check(reply.get("token"), "verify didn't return a token")
    return reply


def create_feature_account(ctx):
    """Creates the features account and the administrator used by the admin steps."""
    reply = create_account(ctx, FEATURE_FULL_NAME, ctx.feature_email)
    ctx.feature_token = reply["token"]
    ctx.feature_user_id = reply["user"]["_id"]
    ctx.moderator_token = create_account(ctx, "Admin Tester", ctx.moderator_email)["token"]
    promoted = subprocess.run(
        ["node", "--env-file-if-exists=.env", "scripts/set-admin-role.js", "grant", ctx.moderator_email],
        cwd=BACKEND, capture_output=True, text=True,
    )
    check(promoted.returncode == 0, f"could not grant admin role: {promoted.stdout}{promoted.stderr}")


def find_plan_slot(ctx):
    """Finds a room and a future start with PLAN_MINUTES free. Returns None if none."""
    today = datetime.now(NEW_YORK).date()
    for room in ctx.rooms[:PLAN_ROOMS_TO_TRY]:
        for days in PLAN_DAYS_AHEAD:
            date = (today + timedelta(days=days)).isoformat()
            for time_of_day in PLAN_TIMES:
                path = f"/api/plans/window/{room['_id']}?date={date}&time={time_of_day}"
                status, window = http(ctx, "GET", path)
                if status == 200 and window["maxMinutes"] >= PLAN_MINUTES:
                    starts_at = window["startsAt"]
                    return SimpleNamespace(
                        room_id=room["_id"], date=date, time=time_of_day, starts_at=starts_at
                    )
    return None


def planned_count(ctx, slot):
    path = f"/api/plans/room/{slot.room_id}/count?at={urllib.parse.quote(slot.starts_at)}"
    return expect_status(http(ctx, "GET", path), 200, "planned count")["count"]


def plan_body(slot):
    return {
        "roomId": slot.room_id,
        "date": slot.date,
        "time": slot.time,
        "durationMinutes": PLAN_MINUTES,
    }


def room_updates(ctx, room_id, token=None):
    path = f"/api/discussions/room/{room_id}?period=today"
    return expect_status(http(ctx, "GET", path, token=token), 200, "list room updates")["items"]


def find_update(ctx, token=None):
    items = room_updates(ctx, ctx.room_id, token)
    return next((item for item in items if item["_id"] == ctx.post_id), None)


@features("a second throwaway account is created and logged in")
def _(ctx):
    create_feature_account(ctx)
    ctx.rooms = expect_status(http(ctx, "GET", "/api/rooms"), 200, "GET /api/rooms")
    check(ctx.rooms, "the database has no rooms")
    return f"{ctx.feature_email}, moderator {ctx.moderator_email}"


@features("check-in window: reports whether the room is open and free")
def _(ctx):
    # Prefer a room that is free right now, so the check-in below can actually happen
    for room in ctx.rooms:
        path = f"/api/checkins/window/{room['_id']}"
        window = call(ctx, "GET", path, 200, "check-in window")
        for key in ("maxMinutes", "isOccupied", "isClosed"):
            check(key in window, f"window is missing {key}: {json.dumps(window)}")
        if window["maxMinutes"] > 0:
            break
    ctx.room_id, ctx.checkin_window = room["_id"], window
    call(ctx, "GET", "/api/checkins/window/not-a-room", 400, "window for an unknown room")
    return "closed now" if window["isClosed"] else f"{window['maxMinutes']} min free"


@features("check-in: refused when closed or blocked, otherwise works and shows up")
def _(ctx):
    window, room_id, token = ctx.checkin_window, ctx.room_id, ctx.feature_token
    body = {"roomId": room_id, "durationMinutes": 1}
    if window["isClosed"]:
        reply = call(ctx, "PUT", CHECKIN, 409, "check in while closed", body, token)
        check(reply.get("code") == "CLOSED", f"expected code CLOSED: {json.dumps(reply)}")
        check(not checkin_log_rows(ctx.feature_user_id), "a refused check-in was logged")
        return "closed: refused with CLOSED"
    if window["maxMinutes"] == 0:
        call(ctx, "PUT", CHECKIN, 409, "check in to a blocked room", body, token)
        check(not checkin_log_rows(ctx.feature_user_id), "a refused check-in was logged")
        return "a class blocks the room: refused"

    reply = call(ctx, "PUT", CHECKIN, 200, "check in", body, token)
    check(reply.get("roomId") == room_id, f"check-in is for room {reply.get('roomId')!r}")
    mine = call(ctx, "GET", CHECKIN, 200, "GET /mine", token=token)
    check(mine and mine["roomId"] == room_id, f"/mine returned {json.dumps(mine)}")
    counts = expect_status(http(ctx, "GET", "/api/checkins/counts"), 200, "GET /counts")
    in_room = counts.get(room_id, 0)
    check(in_room >= 1, f"/counts shows {in_room} check-ins for the room, expected at least 1")
    rows = [row for row in checkin_log_rows(ctx.feature_user_id) if row["roomId"] == room_id]
    check(len(rows) == 1, f"expected 1 log row for the room, found {len(rows)}")
    check(rows[0]["leftEarlyAt"] is None, "the log row is marked left early before check-out")
    # "Add time": the same room again extends the stay and its log row, not its start
    started_at, ends_at = rows[0]["startedAt"], rows[0]["endsAt"]
    longer = {"roomId": room_id, "durationMinutes": 2 if window["maxMinutes"] >= 2 else 1}
    extended = call(ctx, "PUT", CHECKIN, 200, "add time", longer, token)
    rows = [row for row in checkin_log_rows(ctx.feature_user_id) if row["roomId"] == room_id]
    check(len(rows) == 1, f"add time left {len(rows)} log rows for the room, expected 1")
    check(rows[0]["startedAt"] == started_at, "add time changed the log row's startedAt")
    check(rows[0]["endsAt"] == extended["endsAt"], "the log row's endsAt is not the new end time")
    check(rows[0]["endsAt"] != ends_at, "add time did not change the log row's endsAt")
    call(ctx, "DELETE", CHECKIN, 204, "check out", token=token)
    rows = [row for row in checkin_log_rows(ctx.feature_user_id) if row["roomId"] == room_id]
    check(rows[0]["leftEarlyAt"], "leftEarlyAt is not set on the log row after check-out")
    mine = call(ctx, "GET", CHECKIN, 200, "GET /mine after check-out", token=token)
    check(mine is None, f"/mine still shows a stay after check-out: {json.dumps(mine)}")
    ctx.checked_in_room = room_id
    return "checked in, logged, counted, checked out"


@features("check-in needs a login")
def _(ctx):
    body = {"roomId": ctx.room_id, "durationMinutes": 1}
    call(ctx, "PUT", CHECKIN, 401, "check in without a token", body)


@features("admin: only an administrator can read a room's check-in history")
def _(ctx):
    room_id = ctx.room_id
    path = f"/api/admin/rooms/{room_id}/checkins"
    call(ctx, "GET", path, 401, "admin history without a token")
    call(ctx, "GET", path, 403, "admin history as a student", token=ctx.feature_token)
    call(ctx, "GET", "/api/admin/rooms/not-a-room/checkins", 404, "unknown room", token=ctx.moderator_token)
    call(ctx, "GET", f"{path}?offset=-1", 400, "bad offset", token=ctx.moderator_token)
    call(ctx, "GET", f"{path}?from=nope", 400, "bad date", token=ctx.moderator_token)
    reply = call(ctx, "GET", path, 200, "admin history", token=ctx.moderator_token)
    check(reply["roomId"] == room_id and reply["hasMore"] in (True, False), json.dumps(reply)[:200])
    if getattr(ctx, "checked_in_room", None) != room_id:
        return "no check-in happened (closed or blocked), so only access was checked"
    mine = [item for item in reply["items"] if (item["student"] or {}).get("email") == ctx.feature_email]
    check(len(mine) == 1, f"expected 1 history row for the test student, found {len(mine)}")
    item = mine[0]
    check(item["student"]["name"] == FEATURE_FULL_NAME, f"student shown as {item['student']!r}")
    check(item["deleted"] is False, "a live student is marked deleted")
    check(item["active"] is False, "the stay is still active after check-out")
    check(item["leftEarlyAt"], "leftEarlyAt is not set after check-out")
    check("userId" not in item and ctx.feature_user_id not in json.dumps(reply), "the user id leaked")
    return "403 for a student, 401 without a token, row shown after check-out"


@features("plans: a free future slot exists")
def _(ctx):
    ctx.slot = find_plan_slot(ctx)
    check(ctx.slot, "no free slot found in the next 7 days; raise PLAN_ROOMS_TO_TRY")
    return f"{ctx.slot.date} {ctx.slot.time} in {ctx.slot.room_id}"


@features("plans: a plan is created and appears in /mine and the room count")
def _(ctx):
    token = ctx.feature_token
    ctx.count_before = planned_count(ctx, ctx.slot)
    plan = call(ctx, "POST", PLANS, 201, "create plan", plan_body(ctx.slot), token)
    ctx.plan_id = plan["id"]
    mine = call(ctx, "GET", PLANS, 200, "GET /mine", token=token)
    check(any(item["id"] == ctx.plan_id for item in mine), "the new plan is not in /mine")
    count = planned_count(ctx, ctx.slot)
    expected = ctx.count_before + 1
    check(count == expected, f"planned count is {count}, expected {expected}")


@features("plans: an overlapping plan is refused")
def _(ctx):
    response = http(ctx, "POST", PLANS, plan_body(ctx.slot), ctx.feature_token)
    reply = expect_status(response, 409, "overlapping plan")
    code = reply.get("code")
    check(code == "OVERLAPPING_PLAN", f"expected OVERLAPPING_PLAN, got {code!r}")


@features("plans: cancelling removes it from /mine and the room count")
def _(ctx):
    token = ctx.feature_token
    call(ctx, "DELETE", f"/api/plans/mine/{ctx.plan_id}", 204, "cancel plan", token=token)
    mine = call(ctx, "GET", PLANS, 200, "GET /mine", token=token)
    still_listed = any(item["id"] == ctx.plan_id for item in mine)
    check(not still_listed, "the cancelled plan is still in /mine")
    count = planned_count(ctx, ctx.slot)
    check(count == ctx.count_before, f"planned count is {count}, expected {ctx.count_before}")


@features("plans: creating one needs a login")
def _(ctx):
    call(ctx, "POST", PLANS, 401, "plan without a token", plan_body(ctx.slot))


@features("room updates: a post lists with first name and last initial only")
def _(ctx):
    until = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    body = {"category": "general", "text": "hssf test update", "relevantUntil": until}
    response = http(ctx, "POST", f"/api/discussions/room/{ctx.room_id}", body, ctx.feature_token)
    ctx.post_id = expect_status(response, 201, "post an update")["id"]
    post = find_update(ctx)
    check(post, "the new update is not listed")
    shown = post["authorName"]
    check(shown == "Feature T.", f"author shown as {shown!r}, expected 'Feature T.'")
    check("Tester" not in json.dumps(post), "the full last name leaked into the response")


@features("room updates: editing without relevantUntil keeps the end time")
def _(ctx):
    before = find_update(ctx)
    check(before["relevantUntil"], "the update has no end time to keep")
    edit = {"category": "general", "text": "hssf test update (edited)"}
    path = f"/api/discussions/post/{ctx.post_id}"
    expect_status(http(ctx, "PATCH", path, edit, ctx.feature_token), 204, "edit the update")
    after = find_update(ctx)
    check(after["text"] == edit["text"], f"text is {after['text']!r}")
    check(after["editedAt"], "editedAt was not set")
    kept = after["relevantUntil"] == before["relevantUntil"]
    check(kept, "the edit changed or cleared the end time")


@features("room updates: like and unlike")
def _(ctx):
    token = ctx.feature_token
    path = f"/api/discussions/post/{ctx.post_id}/like"
    expect_status(http(ctx, "PUT", path, token=token), 204, "like")
    liked = find_update(ctx, token)
    check(liked["likeCount"] == 1 and liked["liked"] is True, f"after liking: {liked}")
    check(find_update(ctx)["liked"] is False, "a reader without a login sees the post as liked")
    expect_status(http(ctx, "DELETE", path, token=token), 204, "unlike")
    unliked = find_update(ctx, token)
    check(unliked["likeCount"] == 0 and unliked["liked"] is False, "the like was not removed")


@features("room updates: reading with an invalid token still works")
def _(ctx):
    listed = find_update(ctx, "not-a-real-token")
    check(listed, "the update is not listed for a reader with a bad token")


@features("room updates: unknown paths are 404 and writes need a login")
def _(ctx):
    call(ctx, "GET", "/api/discussions/nothing-here", 404, "unknown discussions path")
    body = {"category": "general", "text": "no login"}
    room_path = f"/api/discussions/room/{ctx.room_id}"
    call(ctx, "POST", room_path, 401, "post without a token", body)
    like_path = f"/api/discussions/post/{ctx.post_id}/like"
    call(ctx, "PUT", like_path, 401, "like without a token")


@features("deleting the account anonymizes its update and cancels its plan")
def _(ctx):
    token = ctx.feature_token
    # The earlier update is liked again, so the account owns a post, a like and a plan
    like_path = f"/api/discussions/post/{ctx.post_id}/like"
    call(ctx, "PUT", like_path, 204, "like", token=token)
    count_before = planned_count(ctx, ctx.slot)
    call(ctx, "POST", PLANS, 201, "create plan", plan_body(ctx.slot), token)
    check(planned_count(ctx, ctx.slot) == count_before + 1, "the plan was not counted")

    password = {"password": TEST_PASSWORD}
    call(ctx, "DELETE", "/api/users/me", 204, "delete account", password, token)
    ctx.feature_token = None
    ctx.feature_account_deleted = True
    post = find_update(ctx)
    check(post, "the deleted account's update disappeared instead of being anonymized")
    shown = post["authorName"]
    check(shown == DELETED_AUTHOR, f"author shown as {shown!r}, expected {DELETED_AUTHOR!r}")
    check(post["likeCount"] == 1, f"the like was lost: {post['likeCount']} like(s)")
    room_json = json.dumps(call(ctx, "GET", f"/api/discussions/room/{ctx.room_id}", 200, "room"))
    for secret in (FEATURE_FULL_NAME, ctx.feature_email):
        check(secret not in room_json, f"{secret!r} is still in the room's discussion")
    count_after = planned_count(ctx, ctx.slot)
    check(count_after == count_before, f"planned count is {count_after}, expected {count_before}")

    # The anonymized data would stay in the real database, so remove it now the checks are done
    ctx.purged = purge_test_data("post", ctx.post_id)
    check(ctx.purged is not None, "could not purge the anonymized test data")


# Runner ----------------------------------------------------------------------


def load_scraper_data(ctx):
    ctx.room_records = json.loads((DATA_DIR / "hunter-room-inventory.json").read_text())
    ctx.section_records = json.loads((DATA_DIR / "hunter-all-subjects-schedule.json").read_text())
    ctx.terms = [item["term"] for item in json.loads((DATA_DIR / "scrape-summary.json").read_text())["terms"]]
    repeats = Counter(json.dumps(record, sort_keys=True) for record in ctx.section_records)
    ctx.file_duplicate_groups = sum(1 for n in repeats.values() if n > 1)


def run_test(ctx, description, fn):
    """Runs one test and prints its result line. Returns 'passed' or 'failed'."""
    if Style.on:
        print(f"  {Style.dim('…')} {description}", end="", flush=True)
    started = time.monotonic()
    try:
        detail = fn(ctx)
        outcome, mark, message = "passed", Style.green("✓"), None
    except TestFailure as failure:
        detail, outcome, mark, message = None, "failed", Style.red("✗"), str(failure)
    except Exception as error:  # a bug in the test itself, or the server went away
        detail, outcome, mark, message = None, "failed", Style.red("✗"), f"{type(error).__name__}: {error}"
    elapsed = format_duration(time.monotonic() - started)

    if Style.on:
        print("\r\033[K", end="")
    line = f"  {mark} {description}"
    if detail:
        line += Style.dim(f"  {detail}")
    print(f"{line}  {Style.dim(elapsed)}")
    if message:
        for text in message.splitlines():
            print(Style.red(f"      {text}"))
    return outcome


def run_suites(ctx, names):
    counts = Counter()
    for name in names:
        info = SUITES[name]
        print(f"\n{Style.bold(info['title'])}")
        failed = False
        for description, fn in info["tests"]:
            # Tests in a suite build on each other, so stop at the first failure
            if failed:
                print(f"  {Style.yellow('-')} {Style.dim(description + '  (skipped)')}")
                counts["skipped"] += 1
                continue
            outcome = run_test(ctx, description, fn)
            counts[outcome] += 1
            failed = outcome == "failed"
    return counts


def main():
    parser = argparse.ArgumentParser(description="End-to-end tests for the backend.")
    parser.add_argument("--only", choices=SUITES, action="append", help="run only this suite (can repeat)")
    parser.add_argument("--port", type=int, default=3099, help="port for the test server (default 3099)")
    parser.add_argument("-v", "--verbose", action="store_true", help="print the server log and command output")
    parser.add_argument("--list", action="store_true", help="list the tests and exit")
    parser.add_argument("--no-color", action="store_true", help="plain output")
    args = parser.parse_args()

    if args.no_color:
        Style.on = False
    names = args.only or list(SUITES)

    if args.list:
        for name in names:
            print(f"{Style.bold(name)}  {SUITES[name]['title']}")
            for description, _ in SUITES[name]["tests"]:
                print(f"  - {description}")
        return 0

    moderator_email = f"{TEST_EMAIL_PREFIX}{secrets.token_hex(4)}@myhunter.cuny.edu"
    ctx = SimpleNamespace(
        server=Server(args.port, moderator_email),
        email=f"{TEST_EMAIL_PREFIX}{secrets.token_hex(4)}@myhunter.cuny.edu",
        feature_email=f"{TEST_EMAIL_PREFIX}{secrets.token_hex(4)}@myhunter.cuny.edu",
        moderator_email=moderator_email,
        feature_token=None,
        moderator_token=None,
        feature_user_id=None,
        feature_account_deleted=False,
        purged=None,
        verbose=args.verbose,
        command_logs=[],
    )
    load_scraper_data(ctx)

    print(Style.bold("Hunter Study Space Finder · backend tests"))
    started = time.monotonic()
    try:
        ctx.server.start()
    except RuntimeError as error:
        print(Style.red(f"\nCould not start the server: {error}"))
        return 1
    print(Style.dim(f"server {ctx.server.base_url} · test user {ctx.email}"))

    try:
        counts = run_suites(ctx, names)
    finally:
        # Removes the features account's data too, even if a test failed. An account that was
        # never deleted through the API is purged by id, so it leaves nothing to anonymize.
        if ctx.feature_user_id and not ctx.feature_account_deleted:
            ctx.purged = purge_test_data("user", ctx.feature_user_id)
        elif ctx.feature_account_deleted and ctx.purged is None:
            ctx.purged = purge_test_data("post", ctx.post_id)
        ctx.server.stop()
        deleted = delete_test_users()

    if args.verbose:
        print(f"\n{Style.bold('Server log')}\n{Style.dim(ctx.server.log(indent='  '))}")
        for command, output in ctx.command_logs:
            print(f"\n{Style.bold('$ ' + command)}\n{Style.dim(chr(10).join('  ' + l for l in output.splitlines()))}")

    cleanup = "could not remove test accounts" if deleted is None else f"removed {deleted} test account(s)"
    if ctx.feature_user_id:
        cleanup += ", purged test data" if ctx.purged is not None else ", could not purge test data"
    summary = [Style.green(f"{counts['passed']} passed")]
    if counts["failed"]:
        summary.append(Style.red(f"{counts['failed']} failed"))
    if counts["skipped"]:
        summary.append(Style.yellow(f"{counts['skipped']} skipped"))
    print(f"\n{' · '.join(summary)}  {Style.dim(f'in {format_duration(time.monotonic() - started)} · {cleanup}')}")
    return 1 if counts["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
