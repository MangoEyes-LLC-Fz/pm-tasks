# Where the hub is today

**Updated 2026-12-02.** This page is the first thing a new session reads: what is live, what
changed last, what is being watched, what waits on Arun, and how to see the live hub. It is rewritten at the end of
every working session; the history behind every line is in `docs/STATE.md` (dated decisions) and `git log`.

## Live, on `main`

Everything in `docs/FEATURES.md` marked Live or Built is deployed once this branch is merged. Vercel project
`mangoeyes-task-hub` (pm-tasks.vercel.app) deploys `main`. The database is Neon project `delicate-king-60816111`
(lhr1, Launch). The app talks to it with the Neon HTTP driver (`@neondatabase/serverless`), one query at a time.

The hub in one breath: client asks arrive from Google Chat (DM and the Drop space), mail (taskhub@ and the group
clientsuccess.team@ in To or Cc), client Slack channels and Google Meet notes; every item is sorted into task,
reminder, idea, rule or note; only a task is proposed, as a card in the feed thread addressed to a person, and only
their tap makes the Pulp card (To Do, assigned) and the PM Overview sheet row; every card on every department board is
mirrored so Claude can answer about all of them; the 10:00 India post names what each person has to do today.

## What changed on 2026-12-02

**The Grok dev-bot hand-off is built (feature 1.14, `src/lib/devbot.ts`), and ships dormant.** MangoEyes builds each
client's website and landing pages with that client's own Grok bot, reached by email at `develop+<tag>@mangoeyesagency.com`.
The team used to copy a client's Slack/email requirement into a thread with the bot by hand, on the bot's scan schedule.
Now, when a message from a client channel (Slack, email, Chat DM/Drop) produces a **task** that is dev work — department
`dev`, or the words name a website or a landing page — and the client has a bot wired in Config, the hub emails that bot
the client's own words verbatim plus the source link, **client-success (`clientsuccess.team@`) on Cc every time**, so the
bot previews and gets approval on that email thread exactly as today. The send is automatic and does not wait on the feed;
it leaves one `📨 Sent to the <client> <surface> dev bot…` line in the message's feed thread.

- **Surface (website vs landing page):** explicit words win; else the client's `dev_bot_default` (blank = website); a
  client with a single bot gets that one when unclear; an explicit surface with no bot is left for the team to send by hand.
- **No model call** — surface detection is deterministic keywords. Only the Gmail send costs anything.
- **Loop guard:** the hub's own hand-off mail (the team group is an intake address), the bot's replies (`develop+…`
  senders) and every reply on a hand-off thread (`dev_bot_sends.gmail_thread_id`) are skipped by the mail reader, so an
  acknowledgement is never read as a new ask.
- **It changes nothing on live traffic until Arun does three things** (see "Waiting on Arun"): grant the `gmail.send`
  scope, fill the Config addresses, set `DEV_BOT_FORWARD=true`. Inert for any client with no bot wired. `hub_status.devBot`
  shows the switch, the wired clients and the last sends. 249 tests, tsc clean.

## What changed on 2026-11-16

**The database can suspend outside work hours** (`src/lib/quiet-hours.ts`). The 12 Nov path still touched Postgres on every cron, so Neon never slept. Monday to Friday 11:00 to 22:30 IST (05:30 to 17:00 UTC) the three crons are unchanged. Outside that, including Saturday and Sunday, `/api/tick`, `/api/inbox-tick` and `/api/meet-tick` return `{ skipped: "quiet" }` before any database call unless the UTC minute is :00, :15, :30 or :45. `/api/eod` is not gated. 04:30 and 04:45 UTC still enter the tick, so the Gmail requeue and the morning catch-up still run. Health and the 10:00 brief allow a 20-minute heartbeat outside those hours. `QUIET_START_UTC` and `QUIET_END_UTC` move the clock. Expected saving about $8 a month off the $20, if nights stay quiet. Trade-off: overnight and all weekend, pickup waits up to 15 minutes.

- **`asks_without_card`, a new read tool in Claude** (5.3, `hub.ts`): what a client asked that has no card, per
  client and window: still waiting for a decision, or closed after five working days with nobody deciding. Made to
  answer Arun's question about October and November. `client_summary` carries the same list for 60 days.
  Result of the check, 16 Nov: 521 task asks since 1 Oct have no card of their own or tied to them (75 still waiting,
  446 closed with nobody deciding; 75 of the 521 carry a likely card). 201 were sent by clients themselves, 228 by
  the team in its own mails, 92 came from meeting notes. By client: The SKIN Firm 129, House Of Health 103, HC MedSpa
  86, Leicester MediSpa 81, The Eye Doctor 70, Abela 28, Dr Tanov 24; eight clients have none recorded. "No card" is
  not "not done": work done without a card, or under one broad card, is not visible to the hub. Arun has the list.

## What changed on 2026-11-13 (second session: three faults fixed)

- **The sheet mirror stays inside Google's read limit** (3.7, `sheets.ts`, `sheet-sync.ts`). A run was about 85
  requests in a minute against a limit of 60, so the tabs last in the alphabet failed every ten minutes and the run
  never settled. Now a run is two requests: the tab list and one `values.batchGet` for every client tab.
- **Monday's ideas fit in one post** (4.8, `ideas.ts`, `morning.ts`). One card per undecided idea ever raised ran into
  Chat's rate limit, the run failed without recording the day, and a partial ideas thread came back every weekday.
  Now at most 25 cards, the newest of the last four weeks; the older ones stay on record with one closing line; a
  failed card is reported and the day still counts.
- **A mail finds its client from more than its sender** (1.8, `gmail.ts`, `resolve.ts`). A team member's mail: who it
  was sent to (To and Cc, one client among them). Any mail: the conversation it belongs to, when the earlier mails of
  that thread are filed under one client. A sender outside the team: their own earlier mails. A recipient of a team
  mail is also recognised that way. The mails of the last
  14 days waiting on "which client?" are looked at again by the job `mail_recipients`, once after the deploy and
  after every client pick on a mail. `hub_status` shows `mailsWaitingOnClient14d` and `mail_client_rerun_last`.

## What changed on 2026-11-13 (first session)

**Every way a card can be made now closes its ask, and the past is being brought into line** (3.12, `match.ts`,
`pipeline.ts`). Three additions to the card match of 12 Nov:

- **Made through the Task Hub connector in Claude** while the same ask waits in the feed: the card is made for the
  waiting ask (its proposal card becomes the outcome line; Claude gets the link). Before, the hub answered "no card
  yet" and made nothing, or left the first ask waiting. A repeat seen only afterwards folds the waiting ask into the
  Claude card, with the undo button, or asks the person.
- **Made after someone tapped No card, or after the ask expired:** tied in the record; the feed is untouched.
- **The whole history, once:** every ask since 22 Sep that expired or was answered "No card" and has no card, against
  all of that client's hand-made cards in the window. Starts on the first tick after the deploy, about five model
  calls a minute, 500 at most, record only. `hub_status.cardMatch.history` shows the counts and a sample of pairs.

## What changed on 2026-11-12

**A card made outside the feed closes its waiting ask** (feature 3.12, `src/lib/match.ts`; second session of the day).
The team sometimes makes the card straight in Pulp instead of tapping Create card. The hub mirrored that card but
never tied it to the ask, so the ask stayed "waiting" in the feed and in the 10:00 post (88 items that morning). Now:

- A hand-made card that the board read has just stored, for a client with an ask waiting, is compared with those asks
  by a queue job. The ask's id or link on the card, or the same title, is proof for free. Otherwise one small model
  call judges whether it is the same work, whatever the wording, on `claude-haiku-5-5` (`LLM_MODEL_MATCH`).
- Certain: the ask is closed and tied to the card; the proposal card becomes one line with **Not the same task**.
  Likely: a question with **Yes, same task** / **No, different**. Nothing else changes.
- The same look runs once when a proposal is stored, for a card the team made in the three days before.
- Cost was the condition. No schedule, no query on a quiet minute, 40 calls a day at most, the cheapest model.
  `hub_status.cardMatch` shows the 30-day cost and the catch-up.
- A one-time catch-up starts by itself on the first tick after the deploy: every ask waiting or expired since 22 Sep,
  five calls a minute, 300 at most, nothing new posted. Likely matches on waiting asks show in the next 10:00 post as
  "a card may already exist".

**The database can suspend when nobody is asking it anything.** November's Neon bill showed 0.25 CU every hour, about
$20, with scale to zero already on. The compute never got five quiet minutes. The cause was not a pool left open.
It was the schedules, and the health check, touching Postgres on every run:

- `/api/tick`, every minute, read and wrote even when nothing had changed (schema hash, every client row, the queue,
  every due Pulp card's `pulp_checked_at`, reminders, the morning-post flag, `tick_last`).
- `/api/inbox-tick`, every minute, three times, wrote `chat_inbox_last` even when the Drop space had nothing new.
- `/api/meet-tick`, every five minutes, read cursors and wrote `meet_poll_last` before it knew if a notes doc was new.
- `/api/health`, which the uptime monitor calls, ran several queries on every ping.

The crons still fire on the same schedules. Drop is still read every 20 seconds, mail every minute, Pulp on the same
rotation, a reminder at the minute it is due, the 10:00 post at 10:00. What they remember between runs (the next
job, the next reminder, board fingerprints, the card lists, the poll heartbeats) is kept in the Vercel Runtime Cache,
not in Neon (`src/lib/idle.ts`). Postgres is opened only when a row changed, a job or a reminder is due, the morning
post is due, or six hours have passed since an empty queue was confirmed. `/api/health` does not open it.
`/api/health?deep=1` does. If the runtime cache is missing, the tick JSON says `idleCache: "off"` and every check
hits Postgres as before.

## Being watched (proofs that need real traffic)

- **The dev-bot hand-off (1.14), once Arun turns it on.** The first real website/landing-page task for a wired client
  should: send to the right `develop+…` bot with `clientsuccess.team@` on Cc, drop a `📨 Sent to…` line in that
  message's feed thread, and show in `hub_status.devBot.recent`. The bot's reply and any team reply on that thread must
  **not** appear as new feed asks (the loop guard). An unclear surface should go to the website bot (or the client's
  `dev_bot_default`); a client with one bot should use it; an explicit website task for a client with only an LP bot
  should leave a "send by hand" line, not go to the LP bot. If the `gmail.send` scope is not yet granted, the thread line
  should say the hub still needs permission and the task should be left for the team — nothing lost.
- After this deploys: a quiet night and a Saturday show Neon suspended for stretches of about ten minutes, not 0.25 CU the whole time. A skipped cron returns `skipped: "quiet"`. Weekday 11:00 to 22:30 IST still polls every minute. The Tuesday 10:00 IST post still appears. A Drop message or reminder inside those hours is not delayed. One sent after 22:30 waits until the next :00, :15, :30 or :45.
- Checked 16 Nov, 12:30 UTC: every poll current, no queue errors, no stuck messages. Sheet: 16 tabs, no errors.
  Mail: none waiting on a client. Monday's ideas: 25 cards posted, 116 kept on record, no errors; the last thing to
  see is no ideas post on Tuesday 17 Nov. The card match's question was answered in the feed by a person that
  morning ("No, different"), so the live question path works on real traffic. The 10:00 post listed 98 waiting.
- The three fixes of 13 Nov (SOAK, "Watch after the 2026-11-13 fixes"). Sheet: proven, the 12:30 UTC run read 16
  tabs with no errors (before: quota errors on six tabs every run). Mail: 10 mails waited on a client after the first
  deploy; the second look (12:44 UTC) filed 9 of 11 under Leicester MediSpa by their conversation and two asks from
  them were proposed; the third step's look (16:15 UTC) filed the last two. Proven: `mailsWaitingOnClient14d` is 0, no queue errors, no
  stuck messages. Still to see on real traffic: the next team mail to a client with the group in Cc arriving with
  no question. Old asks in a conversation
  filed late (the Leicester MediSpa thread) may come up as proposals; the card match ties the ones already made.
  Ideas: Monday 16 Nov 10:00 India, one post of at most 25 cards and none on Tuesday.

- The history pass is done (13 Nov, 11:07 to 11:25 UTC): 658 asks that had expired or been answered "No card" and had
  no card of their own, 77 calls, about four cents. 2 more were tied for certain (both read by hand, both right),
  72 got a `likelyCard` on the record, 584 have no card the hub can find. None of the tied ones was a "No card" ask:
  the guess that people tap No card after making the card by hand did not hold. With the 12 Nov catch-up the past
  stands at 34 asks tied to a hand-made card, 72 likely, the rest without a card. Total cost of the card match so far:
  $0.08. Still to see on real traffic: the first card filed through Claude for a task already waiting in the feed
  coming back as "Card created" with the link, and that thread's proposal card carrying the outcome line.
- The card match (3.12). The catch-up is proven: it finished 17 minutes after the deploy (18:41 to 18:58 UTC), read 701
  asks in 76 calls for $0.04 on `claude-haiku-5-5`, tied 32 asks to their hand-made cards (12 that were still waiting,
  20 that had expired) and marked 9 waiting asks "a card may already exist". All 32 pairs were read by hand in
  `hub_status.cardMatch.catchUp.pairs` and look right; one is soft (an expired "weekly SEO report for Dr Tanov" tied
  to the Week 45 update card). No queue errors. Still to see on real traffic: the first hand-made card for a client
  with an ask waiting turning that ask's proposal card into the "already has a card in Pulp" line, or a question,
  within about six minutes; the 13 Nov 10:00 post shorter by the 12 closed asks, with the 9 marked items carrying a
  card link; a quiet hour still showing the compute suspended.
- After this deploys, a quiet hour (no mail, no Drop message, no Slack event, no reminder due) should show the Neon
  compute suspended, not 0.25 CU. The tick log should say `idleCache: "on"`. `/api/health` should be `ok: true` with
  `db.touched: false`.
- A real Drop message, a real mail, a real Slack event, and a reminder whose time has come should still reach the
  feed on the old schedules. `hub_status` should show poll times from the last few minutes.
- From 6 Oct, still open until this deploy is the thing being watched: the group-mail fix passed that day. The
  meeting-client repair should already read `done` in `meet_client_repair`; the Meet poll now stops asking after it
  has seen that.

## Waiting on Arun

- **Turn on the dev-bot hand-off (1.14), three steps, in order (details and clicks in `docs/OPS.md`):**
  1. **Google Admin → Domain-wide delegation** for client id `117215744015492300607`: add the scope
     `https://www.googleapis.com/auth/gmail.send` to the existing list (keep the others), Authorise. The hub cannot send
     mail until this is done.
  2. **Config tab:** add columns `dev_bot_web`, `dev_bot_lp`, `dev_bot_default` and fill the addresses per client
     (confirmed list in `docs/STATE.md`, 2026-12-02). Blank `dev_bot_default` = website; `lp` to default a client to the
     landing-page bot. Leave both addresses blank for a client with no bot (WordPress sites, The SKIN Firm).
  3. **Vercel:** set `DEV_BOT_FORWARD=true` and redeploy.
- **Confirm Dr Tanov's website bot.** The confirmed list has `develop+drtanov-web@` (seen on a real mail), but Dr Tanov
  was also named among the WordPress sites with no web bot. Say which is true before wiring Dr Tanov's website column.
- Neon console: leave scale to zero on. A fixed size of 0.25 CU is fine; it does not by itself keep the compute awake.
  Do not add a keep-alive, and do not point the uptime monitor at `/api/health?deep=1`. No other console change.
- After a quiet night, confirm the compute spent most of it suspended. If the tick JSON says `idleCache: "off"`, the
  runtime cache was not available to the cron and the skip did not engage.
- Archive one of the two "Finalise model for endolift training session" cards in Pulp (a duplicate made before the
  twin-title collapse; the hub cannot archive cards).
- Add a client label to the waiting hand-made cards (Video, Graphics); each gets its sheet row within five minutes.
- Config tab: delete the row "Lester Medispa"; add alias "HC Medi Spa" to HC MedSpa and "LMS" to Leicester MediSpa;
  fill `email_domains` for clients that mail from their own domain (HC MedSpa: hcmedspa.com; Abela: abelamedical.co.uk).
- Pulp: the board read is capped at 1000 cards and accepts no paging; the fix is on Pulp's side.

## Awaiting Arun's go (proposed, not built)

- Feed links: the repeat line's link text "open the card"; the morning list's "task to confirm" items linking to
  their feed thread. Proposed 2026-09-30, no answer yet.

## Known limits

- The card match sees only cards the board read sees: a card on a board Pulp caps at 1000 may be missed, and its ask
  then expires after five working days as before. A sheet row typed by hand with no Pulp card is not matched.
- A card with almost nothing written on it ("fix page") cannot be judged: the hub asks, or leaves it.
- Pulp board read cap (above). Slack `files:read` only for the workspaces where it was granted. Chat has no bulk delete.
- The Drop space is read as arun@ (domain-wide delegation); a per-user sign-in is a later option.
- The hub cannot relabel a Pulp card: a card made from a meeting that is later re-filed keeps its old label, and the
  thread says how many.
- A proposal closes when its five working days are up (the minute loop notices then, and the 10:00 post still closes
  them). It is no longer swept every ten minutes.
- An empty queue is confirmed against Postgres every six hours, so a cache write that failed cannot hide a job longer
  than that. A job whose poke was saved is still run at its time.
- If more than 2000 open hub cards or sheet cards are being watched, the quiet Pulp path turns itself off and the
  minute poll hits Postgres as before.
- Model cost is about $3 for 30 days at the current volume (`hub_status.modelSpend30d`).

## How to see the live hub from a session

- The **Task_Hub MCP connector** is the window: `hub_status` (every poll's last run, queue errors, stuck messages with
  their `last_error`), `recent_messages` (with `includeSkipped` for reasons), `search_tasks` (proposals show as
  "Waiting for a decision"), `client_summary`, `daily_summary`, `meetings`, `meeting_detail`, `decisions`, `ideas`, `people`.
  Poll times in `hub_status` prefer the runtime-cache heartbeat when it is newer than the database row.
- `/api/health` is the uptime view and does not open Postgres. `/api/health?deep=1` is the database view.
  `/api/meet-check`, `/api/sheet-check`, `/api/pulp-check` need the cron secret, which Arun holds and which never goes
  into the repository.
- A session cannot reach vercel.app, Arun's browser, Google Admin or the database directly. Live checks go through the
  MCP tools; settings on Google's or Pulp's side are Arun's, with the exact clicks written out for him.
- Never send test messages into the real spaces or client channels; real traffic proves the features (`docs/SOAK.md`).

## Session habits that keep this true

At the end of every session: this page rewritten, `docs/STATE.md` given a dated entry per decision, `docs/FEATURES.md`
rows touched, `docs/SOAK.md` given the proof to watch, `CLAUDE.md` test count right, both branches pushed.
