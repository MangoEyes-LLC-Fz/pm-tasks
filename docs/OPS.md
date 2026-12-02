# Task Hub — operations (Arun)

Everything you may need to do or check. Replace `<SECRET>` with the value of `CRON_SECRET` in Vercel.

## Is it alive?

- **https://pm-tasks.vercel.app/api/health** → `ok: true`, every `…Last` within its interval, `queueErrors: []`. Returns 503 when the minute loop is older than 5 minutes during Monday to Friday 11:00 to 22:30 IST, or older than 20 minutes outside that (the crons run every 15 minutes then). The uptime monitor alerts on that.
- In Claude: **"hub status"** → the same, readable.
- In the feed: the Today brief's **Issues (Arun)** section (only appears when there is one; the brief itself posts at 10:00 India on weekdays, and not at all when nothing is waiting).

## When the feed is quiet and it should not be

1. Health page: `ok` true? `tickAgeSeconds` under 120?
2. The channel's last poll: `chatInboxLast` (Drop space), `gmailPollLast` (mail), `gchatLastEvent` (DM), `meetPollLast`. Each shows `errors`.
3. `queueErrors` and `stuckMessages` in hub status. A stuck message shows why its run died (`last_error`, `failed_at`) and how many re-runs were queued; the watchdog retries it every 10 minutes, up to three times, then marks it failed and posts a ⚠️ line in the feed.
4. `sheetSyncLast.errors` should be empty. "Quota exceeded … Read requests per minute" there means something is reading the sheet tab by tab again; a run is meant to be two requests (2026-11-13).
5. Still nothing: ask the person to send it again (the receipt rule), and tell me what the health page said.

## Add a client

1. PM Overview → **Config** tab → one row: `id` (short, lowercase, no spaces), `name`, `scope` = client, `aliases` (the short names people say: "TED", "Eye Doctor"), `email_domains` (the clinic's mail domain), `whatsapp_numbers`, `sheet_tab` (exact tab name).
2. A tab for the client with the standard headers (copy an existing tab; keep the DONE divider row).
3. Done. The hub reads Config every minute. Check: `https://pm-tasks.vercel.app/api/sheet-check` with the secret shows the tab mapped.

Aliases are matched as whole words only. Names under five letters never match by sound in a voice note, so give short clients an alias people actually say.

## Slack (client workspaces)

1. **Install, in a browser** (the OAuth step cannot run inside the Slack app): sign in to that workspace at slack.com as its owner, then open `https://pm-tasks.vercel.app/api/slack/install` and click Allow. One time per workspace. The page that follows says which client the workspace was linked to.
2. **Invite, from the Slack app** (desktop or phone): in every channel the hub should read, type `/invite @Task Hub`, or channel details → Integrations → Add apps. Private channels too. The hub reads only channels it is in.
3. Nothing else. The workspace is linked to the client by its name on install; if no name matched, the first client message asks "which client?" in the feed and the answer links it for good (the Config row is written for you).

Already installed before 15 Sep (Abela): open the install link once more so the new `files:read` permission (voice clips) is granted.

- Staff are recognised by the `mangoeyesagency.com` email on their Slack profile. A team member on a personal email gets `STAFF_EMAILS` in Vercel.
- The app never writes anything in a client workspace: no reply, no reaction (the 👀 receipt was removed 2026-09-21). The feed is the receipt.
- Reply reminders: 20 min, 1 hour, 1 day, then daily, in the feed, until a team reply in that channel or the Acknowledged button. Marks in `config/noise.yaml`.
- Nothing arriving from a workspace: `https://pm-tasks.vercel.app/api/slack-check` (with the secret) shows, per workspace, whether the token works and which channels the bot is in, plus the last Slack event the hub received and what became of it.

## Claude connections (MCP)

One key per Claude account (accounts are shared, so the hub asks who is filing).

```
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?mcp_key=Team|team@mangoeyesagency.com"   # mint, shown once
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?mcp_list=1"                                # list
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?mcp_revoke=team@mangoeyesagency.com"       # revoke
```

Connect: Claude → Settings → Connectors → Add custom connector → URL from the mint output. Full steps in `docs/MCP.md`.

## Pause everything (emergency stop)

Vercel → pm-tasks → Settings → Environment Variables → `INTAKE_PAUSED` = `true` → Redeploy. Messages are still stored; no cards, no feed lines, no sheet writes. Set it back to `false` and redeploy: everything parked goes through, in order. Not tested in the soak by decision; if it is ever needed we test it then.

## Clean start (used once before go-live; kept for a rerun)

```
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?label_hub_cards=Hub%20test"   # label every hub-made card; lists the sheet rows the hub wrote
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?purge_hub_tests=before:2026-09-16T00:00:00Z"   # forget hub-made records before that moment
```

Order: label, delete the labelled cards in Pulp, delete the listed sheet rows, then purge. The purge never touches sheet-mirrored history or the cost log.

```
curl -H "Authorization: Bearer <SECRET>" "https://pm-tasks.vercel.app/api/setup?clear_chat=all"   # delete every message the hub posted in Task Hub Feed and Task Hub Drop (feed | drop | all)
```

People's own messages stay: Chat has no bulk delete for those. To empty the Drop space completely, delete the space and create a new one with the same name (add the app and `all.team@`, set the 📥 emoji); the hub finds it by name within a minute.

The app's avatar is an image URL in Cloud Console → Google Chat API → Configuration → Avatar URL: `https://pm-tasks.vercel.app/avatars/mango.png` (also `clipboard.png`, `cards.png`, `brain.png`). Do not touch the visibility box on that page.

## Sheet and Pulp rules that keep the hub working

- Rows are found by their **Pulp link**. Move rows freely within a tab; never clear the link; never move a row to another tab.
- Only lists named **Done / Completed / Closed** count as finished. "Ready to Use" does not.
- Sheet Status shows the Pulp **list name as spelled in Pulp**. Keep list names matching the sheet dropdown (fix "Dependancy" → "Dependency" in Pulp).
- Every hub card carries the label `Task Hub`. Boards are the six department boards plus **PMs - Board** for general and internal asks; no client boards. Cards may be moved between boards freely: the hub follows the card, re-derives the department from the new board and puts its labels back.
- **PMs - Board writes rows like every board since 2026-09-28.** (Before: no rows, `sheet: manual` in `config/boards.yaml`; the option is still understood, set it on any department to get the same behaviour). Moving a card from there to a department board writes the row.
- The hub never touches priority, assignee or comments after a row is written.

## Google side (do not change casually)

- Chat app visibility (Cloud Console → Chat API → Configuration) holds `all.team@mangoeyesagency.com`. Every edit re-evaluates the app for every account; leave it.
- Domain-wide delegation for service account `task-hub@mangoeyes-task-hub.iam.gserviceaccount.com` (client id 117215744015492300607): Gmail read/modify (mailbox `arun@`), Chat messages read-only (the Drop space, read as you), Drive read-only (Meet notes, read as each team member; added 2026-09-30), and — once you add it for the dev-bot hand-off (1.14) — Gmail send (`gmail.send`, so the hub can email the Grok bots as taskhub@; added 2026-12-02). Removing a scope stops that channel; for Drive, `meet-check` and `meet_poll_last.errors` name it.
- Intake address: `taskhub@mangoeyesagency.com`, an alias of arun@. `GMAIL_INTAKE_ADDRESS` in Vercel lists the addresses read; group addresses the hub is a member of (`clientsuccess.team@`) are in `config/noise.yaml` under `email_intake_groups`. Remove the old `intake@` alias only after the team has switched.
- Meet: nobody shares a folder. The hub reads Drive as every team member on the Pulp boards with a work address, plus arun@. A new team member is covered the moment they are on a board. `https://pm-tasks.vercel.app/api/meet-check` (with the secret) lists whose Drives are read and whether each can be read; `?run=1` reads new docs now; `?reread=<doc id or URL>` forgets one meeting and reads its notes again (a doc read before Gemini finished, or notes edited by hand); `?since=now` moves the watermark so older docs stay unread; `?forget_cards=<doc id or URL>` keeps the meeting but forgets every card and request made from it (delete the cards in Pulp by hand).

## Grok dev-bot hand-off (feature 1.14) — turning it on

The hub can email a client's website/landing-page requirement straight to that client's Grok bot in real time, with the client-success team Cc'd, so the bot previews on the email thread as today. It ships **off**. Three steps turn it on; until all three are done nothing is sent.

1. **Let the hub send mail (you, in Google Admin — one time).** The hub can read mail but not send. Admin console → **Security → Access and data control → API controls → Domain-wide delegation** → the row for client id **117215744015492300607** (service account `task-hub@mangoeyes-task-hub.iam.gserviceaccount.com`) → **Edit** → in OAuth scopes add `https://www.googleapis.com/auth/gmail.send` to the existing list (keep the others) → **Authorise**. The mail is sent as `taskhub@` (an alias of arun@), so it needs no new mailbox.
2. **Wire each client's bots (Config tab).** Add three columns if they are not there — `dev_bot_web`, `dev_bot_lp`, `dev_bot_default` — and fill the addresses for each client. Confirmed addresses are in `docs/STATE.md` (2026-12-02). Leave `dev_bot_default` blank for website, or put `lp` for a client whose unnamed requests should go to the landing-page bot. A client with only one bot wired gets that one when the surface is unclear. Leave both blank for a client with no bot (the three WordPress sites, The SKIN Firm): the hub skips them and the team sends by hand as now.
3. **Flip the switch (Vercel).** Set `DEV_BOT_FORWARD=true` and redeploy. (Optional: `DEV_BOT_TEAM_CC` to Cc a different address than `clientsuccess.team@`; `GMAIL_SEND_FROM` to send as something other than taskhub@.)

Check: `hub status` → `devBot` shows `enabled`, which clients are wired, and the last sends. The first real website/landing-page task for a wired client should produce a `📨 Sent to the <client> <surface> dev bot…` line in that message's feed thread and an email thread with the bot and the team on it. If the scope is missing, the thread line says the hub still needs permission to send and the task is left for the team — nothing is lost.

To pause it again: `DEV_BOT_FORWARD=false`, or clear a client's addresses in Config (per client). The bot's replies and the team's replies on a hand-off thread are never read back as new asks (the loop guard keys on the `develop+…` senders and the thread id).

## Costs

- Vercel: the hub is billed for every second its functions are alive. Two minute-crons (`tick`, `inbox-tick`) run all day; Pulp cards are fetched ten at a time and the Drop space reader idles about 45 s a minute for the 20-second pick-up Arun chose (2026-09-18: the first nine live days cost about the whole 20-dollar Pro credit because cards were fetched one after another; fixed, expected 8 to 10 dollars a month with the function size set to **Basic** in Vercel → pm-tasks → Settings → Functions → Function CPU). `hub status` → `pulp_poll_last.tickSeconds` shows how long the minute loop lived; `board_mirror_last` shows the five-minute board read (cards per board, new, updated, archived, `capped` when a board is past Pulp's 1000-card read limit). Pulp's own Vercel project gets about 30,000 hub requests a day (was 115,000).
- Neon: compute is billed per CU-hour and suspends about five minutes after the last query (Launch plan, scale to zero on). Monday to Friday 11:00 to 22:30 IST the crons run every minute. Outside that, including Saturday and Sunday, `/api/tick`, `/api/inbox-tick` and `/api/meet-tick` open the database only every 15 minutes, so a quiet night should show the compute suspended for about ten minutes of each quarter-hour, not 0.25 CU the whole time. `QUIET_START_UTC` and `QUIET_END_UTC` move the clock (default `17:00` and `05:30`). `/api/health` does not query the database (the uptime monitor must not use `?deep=1`). The minute loop's JSON includes `idleCache`: `on` means the per-minute skip is active. `off` means the runtime cache was missing and every check that did run hit Postgres. A run that returned for the quarter-hour schedule says `skipped: "quiet"`.
- Model calls: only for understanding a message (about two per message, cached instructions). Logged per call with cost; `hub status` shows the 30-day total. Expect a few dollars a month. The card match (a card made outside the feed, 2026-11-12) runs on the cheapest model, only when a hand-made card meets a waiting ask of the same client, at most 40 calls a day; `hub status` → `cardMatch.spend30d` is its cost, expected in cents. To lower the ceiling or switch the model part off, set `MATCH_DAILY_CAP` in Vercel (0 = off): the free checks (link, id, same title) keep working.
- Speech-to-Text: about 2 cents per audio minute.
- Reading through Claude costs the hub nothing; it is plain database lookups.
- Data is kept forever. Nothing is deleted.

## Where things live

| Thing | Where |
|---|---|
| App, crons, environment variables | Vercel project `pm-tasks`, branch `claude/mangowise-task-automation-3qnd3k` |
| Database | Neon Postgres (Vercel integration) |
| Feed space, Drop space | Google Chat, IDs `AAQAjieDBM4` and `AAQA-Dk7A_k` (renaming a space changes nothing) |
| Clients, aliases, tabs | Config tab of PM Overview |
| Boards, routing, sheet columns, noise rules | `config/*.yaml` in the repo |
| The full feature list and every decision | `docs/FEATURES.md`, `docs/STATE.md` |
