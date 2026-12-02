# Phase 6 — soak on live traffic, then handover

Two hours of soak, one hour of handover. Every row in `docs/FEATURES.md` gets its live check here; a row turns
**Live** only when its check passes on real data. Anything that fails is fixed and re-checked in the same block.
Work top to bottom. Each check says who does it, what to do, and what "pass" looks like.

Google Chat, decided 2026-09-11: the **DM with Task Hub** is the front door for everything (forward, type, voice
note, screenshot), no mention needed, no form. The Intake space is retired. The review space stays, renamed by Arun,
and the hub knows it by ID. Every "Intake:" step below means "in the DM with Task Hub".

Roles: **A** = Arun · **H** = the hub builder (me) · **PM** = one project manager · **C** = someone acting as a client
(a non-MangoEyes Slack account, or a real client who agrees to post one line).

## 0. Before the clock starts (A, about 20 minutes)

| # | Item | Done when |
|---|---|---|
| 0.1 | Google Cloud report from the browser prompt (Storage Admin on the task-hub service account, Cloud Storage API on, billing linked) | Report pasted here |
| 0.2 | Slack: list of client workspaces to install in during the soak, and who holds admin in each | List sent |
| 0.3 | PM names and emails for MCP keys | List sent |
| 0.4 | Who plays the client in the Slack test (0.2's workspace) | Named |
| 0.5 | A real voice note longer than 10 minutes, ready to post in Intake | File ready |
| 0.6 | Housekeeping in Pulp: archive the duplicate "To Do" lists; delete or drag the five meeting-made Staging cards | Done |
| 0.7 | Housekeeping in the sheet: delete the HOH test row from milestone B | Done |
| 0.8 | Everyone who will use the hub is a member of the feed space and has opened a DM with Task Hub (Chat app visibility set for the domain in the Cloud Console) | Confirmed |
| 0.10 | Task Hub Drop space: created, the app and `all.team@` added, and the scope `https://www.googleapis.com/auth/chat.messages.readonly` authorised for the service account under domain-wide delegation | `chat_inbox_last` on hub_status shows the space and no errors |
| 0.9 | Every meeting organiser (Arun, Saurav, each PM who hosts client calls) shares the Meet folder they own ("Meet Recordings" and "Google Meet", whichever exist in their My Drive, plain folder icon, not the ones with a person icon) with `task-hub@mangoeyes-task-hub.iam.gserviceaccount.com` as Viewer | `/api/meet-check` lists each organiser under `organisersCovered` |

## Block A — intake, every channel (40 min)

| # | Register | Who | Do | Pass |
|---|---|---|---|---|
| A1 | 1.3 | A | DM: `HOH: the Book Now button on the contact page is not working on mobile` | Feed line in PM Review within 2 min, 🔴 P1, Dev, Staging card link. Ack in the Intake thread. |
| A2 | 1.4 | A | DM with Task Hub: forward a WhatsApp text with no client name, nothing else typed | Hub asks for the client in the DM thread only. Reply `Abela`. One feed thread with the task line follows; no question card in the feed. |
| A3 | 1.3 | PM | DM the Task Hub: `TED: please update the opening hours on the footer` | Feed line, Dev or Content, card. |
| A4 | 1.5 | — | Dropped: the form is not taught. | — |
| A5 | 1.6 | A | Forward a 30-second voice note, say the client name in it: from the phone WhatsApp → Share → Chat → **Task Hub Drop**; on a computer drop it in the Task Hub DM | Feed line with the transcribed ask. |
| A6 | 1.7 | A | From the phone: WhatsApp → Share → Chat → Task Hub Drop, a voice note over 2 minutes (Gmail → intake@ also works) | "Received, transcribing" line in the feed. Task line within about 5 min. Audio visible in the bucket `mangoeyes-task-hub-task-hub-voice`. |
| A5b | 1.13 | A | Share a text into Task Hub Drop with no client name | Hub asks "which client?" in that message's thread within 2 min. Reply the name there; feed line follows. |
| A7 | 1.8 | A | Email to intake@mangoeyesagency.com, subject `Abela: pricing page shows old prices`, two lines of body | Feed line within 2 min, label "Task Hub" on the mail. |
| A8 | 1.8 | A | Forward a real client email to intake@ with the client name as the first line | Feed line, signature and quoted history not in the card. |
| A9 | 1.1 | C | One line in an Abela Slack channel the app is in: `can you add the new offer banner to the home page` | Feed line, card with the Abela label. Staff replies in that channel produce nothing. |
| A10 | 1.1 | A | Install in the next client workspace: open `https://pm-tasks.vercel.app/api/slack/install`, then `curl -H "Authorization: Bearer <secret>" "https://pm-tasks.vercel.app/api/setup?slack_team=<client>|<T-id>"`, then `/invite @Task Hub` in its channels | Repeat A9 there. Repeat for each workspace in 0.2. |
| A11 | 1.9 | A | Next real Google Meet with Gemini notes, or one 3-minute test call with notes on | Feed line per client action, ideas and decisions visible in Claude (D3). |
| A12 | 1.10 | PM | In their Claude: `add a request for HOH: change the hero image on the home page` | Feed line, Staging card, Claude reports the card link. |
| A13 | 1.11 | A | DM: `please fix the popup` with no client anywhere | Hub asks in the DM. Leave it. Nothing in the feed. It appears under "Needs a person" in C3. |
| A14 | 2.1 | A | DM with Task Hub: `ok thanks 👍`, then a photo with no text | No feed line. DM says "Nothing created: …" for the first and asks for text for the photo. |
| A15 | 2.2 | A | DM: `HOH: two things - the blog page is slow, and can we get a reel for the new laser` | Two feed lines in one post, two cards (Dev and Video). |
| A16 | 2.5 | covered by A1 | | |

Progress (15 Sep): passed A1, A2, A3, A5 (DM and Drop), A5b, A7, A8 (real forwarded reply: unwrapped, client found, thread as context, unhappy-client warning), A12 (Claude asks who is filing; "Anuj via Claude-Arun"), A13, A14, A15, B1 to B7 (yellow row, manual row move, status follow, Done and back; Date Completed fills only where a tab has that column), B9, B10. A7 needed two mail fixes first (self-sent mail was excluded as Sent; staff mail addressed To intake@ was dropped as outgoing). B8 found a bug: a row with a card link but a blank Task cell was skipped by the mirror, so the card was never watched; fixed (the row is mirrored and the hub fills the Task cell from the card), re-check after the next 10-minute mirror by moving the card. B11 skipped by decision (no separate boards). B12 passed (hub_status: no queue errors, no stuck messages). A6 passed (long voice note without an ask: "noted, no card" line and thread reply). B8 passed after the fix (blank Task cell filled from the card; status followed the move within a minute of the mirror import). E1 passed (health ok, queue empty, cache reads above zero). E2 skipped by decision: the kill switch stays Built, tried only if ever needed. E3 passed (no "Needs attention" in the summary, no abandoned jobs, nothing reprocessed unexpectedly). E4 passed (every message of the last two days has a card, a card comment or a reason; three unresolved "which client?" test messages from 14 Sep age out of the brief after three days). E5 passed (the recorded sheet stage matches the sheet for every block B row and the hand-made card). C1, C2, C5, C6 covered by block A. D1 covered by the one-key-per-Claude-account decision. Slack rebuilt to the feed standard on 15 Sep (names, words, voice clips, workspace linking, 20 min / 1 h / 1 day / daily reminders with Acknowledged): A9, A10, C4 prove themselves on the first real client message, A11 (Meet, next real call), C3 (tonight's brief). A10 done (app installed and invited per workspace by Arun). D1 to D3 passed (every Claude account connected with the one key; the six questions answered with real tasks, links and the hand-made card). D5 needs nothing. Handover pages written: `docs/GUIDE.md`, `docs/OPS.md`, `docs/TEAM-BRIEF.md`, `docs/POST-LAUNCH.md`. 18 Sep: PMs board rules built (3.3a, 3.3b); they prove themselves on the first real cards: (1) a PMs-board card dragged to To Do → approved, no row; (2) that card moved to a department board → row within a minute; (3) a Development Staging card dragged to Writers' To Do → row with department Content; (4) a PMs-board card link pasted in a tab by hand → Task cell filled and Status following within 10 minutes. 22 Sep: five kinds and the proposal card built (2.2, 2.5, 2.10, 3.1, 3.3, 4.6–4.9, 1.9 thread layout); they prove themselves on the first real messages: (1) a Drop task → proposal card in the thread addressed to the sender, four dropdowns visible, Create card → card in To Do assigned, sheet row, card replaced by the outcome line; (2) "remind me tomorrow" → ⏰ line with the sender @mentioned at 10:00 next morning, Done closes it; (3) an idea in Slack → 💡 line, then Monday's post with Make it a task / Not now; (4) a client rule → 📌 line and the rule printed on the next proposal for that client; (5) the 10:00 Today brief names people and posts nothing on an empty day; (6) the next meeting's thread reads In short / Decided / To do / Also raised. 23 Sep: cards from Claude made at once (1.10) and the board mirror (3.11) built; they prove themselves on: (1) a card filed through Claude → card in To Do assigned, sheet row, feed line with the outcome, Claude answers with the link; (2) after the first five-minute read, `hub_status` → `board_mirror_last` lists every board with its card count and no errors, and `search_tasks` with the words "HBOT" returns the Video Sprint cards with their list; (3) a card moved by hand on a board shows the new list within five minutes; (4) a mirrored card whose link a PM pastes in the sheet appears once, under the sheet. 29 Sep: the audit's eight points built; they prove themselves on: (1) the next meeting's thread shows "Follow-ups, no card" and its proposals @mention the organiser; (2) tomorrow's 10:00 line is short: proposals older than 5 working days replaced by the ⌛ line, `eod_last.expired` counts them; (3) a client's "@Anuj please …" in Slack → the proposal @mentions Anuj; (4) hub_status `tasks.staging` drops to the cards still on live Staging lists within an hour; (5) `daily_summary` overdue and completed counts look like a week, not a year. 30 Sep: watchdog fixed (a client Slack message that died mid-run was never retried); proves itself on the next stuck message in `hub_status`: it shows `last_error`, `retries` rises by one every 10 minutes, and within 30 minutes it either has an outcome or `skip_reason` failed with a ⚠️ line in the feed. Same day: the reason was a model answer outside an option list; fallbacks added, and Hanah Bull's Leicester question flows on the next queue retry (feed line or ℹ️ note, `queueErrors` empty). Passed 14:20 UTC (no_ask, queue empty). Same day: rules off the Chat card and apart at the bottom of the Pulp card; proves itself on the next proposal for a client with rules (no rules paragraph on the card) and its Create card (Pulp description ends with the "How <client> wants us to work" block). Same day: mail via clientsuccess.team@ in Cc; proves itself on the next client thread the team copies the group on: (1) a reply with no ask → `recent_messages` shows it with reason no_ask and the feed shows nothing; (2) a reply with an ask → a task-to-confirm line addressed to the sender; (3) `gmail_poll_last.read` above zero on a mail where the hub is only in Cc. Same day: Meet notes read as each team member, no folder sharing; proves itself on `meet-check` (every team member `ok: true`, the last 14 days' docs listed with `seenAs`) and on the next meeting whose organiser never shared a folder: its thread appears within 5 minutes of Gemini finishing, and a meeting read before through a shared folder is not read again (`meet_poll_last.found` counts it, `processed` says already read). Same day: a mail sender known from a client's Slack resolves without a Config domain; proves itself on the next mail from a client address (the feed line names the client, no "which client?" card). 28 Sep: rows for hand-made cards (3.6) and the PMs board like every board (3.3a) built; they prove themselves on: (1) a card made by hand in To Do with a client label → row in the client's tab within five minutes, "made by hand in Pulp" in Comments, Status following the next move within two minutes; (2) the same card without a label → no row, named in the next 10:00 brief, row within five minutes of the label being added; (3) a hub card created on the PMs board → row at once; (4) a card in Staging or Backlog → nothing. 5 Oct: a meeting's client is set only with certainty (1.9), the past meetings repaired by the hub; proves itself on: (1) within an hour of the deploy, `meet_poll_last.processed` carries "client repair" lines and `meeting_detail` for "Swathi / Vishnu" reads The SKIN Firm, its thread headline too, with a 👤 line saying why; (2) no new message in any past meeting's thread, only the edited headline; (3) `meet_client_repair` on settings reads done with its counts; (4) the next meeting whose title names nobody the hub knows gets the card and no client until the tap, and its action items follow the tap. 6 Oct: the group-Cc path of 30 Sep had never really run: 42 of the week's 62 mails were dropped as `bulk_precedence` (Google Groups' list headers read as a newsletter's); fixed, and the last three days' drops re-run once. Proves itself on: (1) the first mail poll after the deploy: `gmail_poll_last.outcomes` carries "N mail(s) … re-run" and `recent_messages` (channel email, includeSkipped) shows no `bulk_precedence` newer than the deploy, each re-run mail ending as no_ask, a proposal, or a which-client card; (2) the next client reply through the group with an ask → a task-to-confirm line addressed to the sender within two minutes; (3) a no-ask reply through the group → `no_ask`, nothing in the feed; (4) a real newsletter to arun@ (no group) → still `bulk_precedence` or `newsletter`. (1) and (3) passed 18:29 UTC: the 6 Oct drops re-ran (four tasks to confirm: Heena's Email One draft ×2, Rabbia's image change, Fatima's WhatsApp templates; three which-client cards for mails naming no client, from hcmedspa.com and abelamedical.co.uk, domains not yet in Config; the rest `no_ask`), and Heena's 18:15 mail through the group, the first after the deploy, was read as `no_ask`, not bulk. 12 Nov: a card made outside the feed closes its waiting ask (3.12); proves itself on: (1) `hub_status.cardMatch.catchUp` reads `state: done` within about an hour of the deploy, with `closed` and `noted` counts and `calls` under 300; (2) `cardMatch.spend30d.usd` stays in cents and `model` reads claude-haiku-5-5 (the hub's own model there means the API would not serve the cheap one: tell Arun); (3) the next card a PM makes by hand for a client with an ask waiting → within about six minutes the proposal card in that thread becomes the "already has a card in Pulp" line with **Not the same task**, or a question with two buttons; (4) the next 10:00 post is shorter by the asks that were closed, and any "a card may already exist" item carries the card link; (5) the Neon compute still suspends on a quiet hour (`db.touched: false` on `/api/health`). (1) and (2) passed 18:58 UTC: catch-up done in 17 minutes, 701 asks, 76 calls, $0.04 on claude-haiku-5-5, 32 tied (12 waiting, 20 expired), 9 marked; the 32 pairs read by hand, all plausible; no queue errors. 13 Nov: the Claude path, the "No card" case and the whole-history pass built; they prove themselves on: (1) `hub_status.cardMatch.history.state` reads `done` with `asks`, `tied`, `likely` counts and `calls` under 500, cost in cents; (2) the next card filed through Claude for a task already waiting in the feed → Claude answers "Card created" with the link, and that thread's proposal card reads "Card created by … via Claude-…"; (3) `cardMatch.spend30d.usd` still in cents the day after. (1) passed 11:25 UTC: history done, 658 asks, 77 calls, about four cents, 2 tied (read by hand), 72 likely, 584 with no card found, none of the tied ones a "No card" ask; no queue errors.
Client-matching audit (14 Sep, after a voice note with no client name was filed under TED because "TED" sat inside "reported"): names and aliases now match whole words only; fuzzy (misheard) matches are suggestions the sender confirms with "yes", never decisions; aliases under 5 letters never fuzz. Remaining certain sources, in order: "Client:" prefix, whole-word name or alias, client email domain, WhatsApp number, the thread's client, a name typed in the last 15 minutes. Anything else asks.

## Block B — cards, approval, sheet (30 min)

| # | Register | Who | Do | Pass |
|---|---|---|---|---|
| B1 | 3.1 | PM | Open the A1 card in Pulp | Client label, P1 label, description, original quote, source link, due in 4 hours. |
| B2 | 3.3, 3.4, 3.4a | PM | Drag the A1 card from Staging to To Do | Within 1 min: yellow row in the HOH tab, Status To Do, Pulp link, Comments stamp "approved by drag in Pulp · <time> IST · from Intake, Arun". |
| B3 | 3.4a | PM | Move that row two places up by hand, make it white | Nothing breaks (checked in B5). |
| B4 | 3.5 | PM | Move the card to In Progress | Status cell reads the list name within 1 min. |
| B5 | 3.5 | PM | Move the card to Done | Date Completed filled, row below the DONE divider, still the row moved in B3. |
| B6 | 3.5 | PM | Move the card back to In Progress | Row Status back to In Progress, Date Completed cleared, row above the divider. Then Done again. |
| B7 | 3.2 | A | Drop: `TED: we want a new landing page for the Botox offer` | Card in Staging with the new-page label (Needs scope list dropped 2026-09-15). Drag it to To Do → sheet row, yellow. |
| B8 | 3.6, 3.7 | PM | Create a card by hand in Pulp, paste its link in a new row of the client's tab (the Task cell may stay blank) | Within 10 min Claude lists it (D3) and a blank Task cell shows the card's title. Move the card to Done → within 5 min the row reads Done and sits below the divider. |
| B9 | 2.6 | A | DM: the same text as A1 again | 🔁 line "same as …", comment on the A1 card, no new card. |
| B10 | 2.6 | A | Reply in the DM thread of A1: `also broken on tablet` | 🔁 line "update to …", comment on the card. |
| B11 | 3.9 | — | Skipped 2026-09-15: no card goes to a separate board (Arun). The override is kept for later. | — |
| B12 | 3.8 | H | Read the queue: no failed `create_card` or `sync_sheet` jobs older than 10 min | Empty, or each one explained and fixed. |

## Block C — feed, acknowledgements, summary (15 min)

| # | Register | Who | Do | Pass |
|---|---|---|---|---|
| C1 | 4.1 | all | Read the feed lines from block A | Every line: icon, client, title, department, priority, card link, source. Nothing else. |
| C2 | 4.4 | all | Read the DM replies from block A | Only questions and "Nothing created" lines; silence when a task was created. |
| C3 | 4.6 | A | `curl -H "Authorization: Bearer <secret>" "https://pm-tasks.vercel.app/api/eod?dry=1"` | Created lists block A; Waiting for a person shows Staging and Needs scope; Needs a person shows A13; Completed shows B5; Needs attention is empty. |
| C4 | 4.5 | C | One more Slack line, and nobody replies for 20 min | 💬 line in the feed after 20 min naming who was tagged, Acknowledged button in its thread. Then a staff reply in the channel → no 1-hour line. Left unanswered: ⏰ at 1 hour, 🔴 at a day, then daily. |
| C5 | 4.2 | A | In the DM thread of A13, reply `Perfect Skin` | Message processed, feed line follows. |
| C6 | 4.3 | all | Agree the rule out loud: the feed line is the receipt; no line in 2 minutes → send it again | In the guide. |

## Block D — the hub in each PM's assistant (20 min)

| # | Register | Who | Do | Pass |
|---|---|---|---|---|
| D1 | 5.2 | A | `curl -H "Authorization: Bearer <secret>" "https://pm-tasks.vercel.app/api/setup?mcp_key=<Name>|<email>"` once per PM | Each PM gets their link privately. `?mcp_list` shows them. |
| D2 | 5.1 | PM | Connect the link in Claude (Settings → Connectors → add custom) or Codex, per `docs/MCP.md` | Tool list appears. |
| D3 | 5.3, 5.4 | PM | Ask: `what is pending for Abela`, `what happened in the last meeting with The Eye Doctor`, `Abela, last 30 days`, `what happened today`, `any ideas raised this week`, `hub status` | Answers name real tasks with links, sheet history included, B8's hand-made card included. |
| D4 | 1.10 | covered by A12 | | |
| D5 | 5.5 | PM | Ask one question that mixes hub data with an Ads or CRM connector they already have | The assistant combines both. Nothing to build. |

## Block E — nothing gets lost (15 min)

| # | Register | Who | Do | Pass |
|---|---|---|---|---|
| E1 | 6.4 | A | Open `https://pm-tasks.vercel.app/api/health` | `ok: true`, every `…Last` time within its interval, `queueErrors` empty. |
| E2 | 1.12 | A | Vercel → Settings → Environment Variables → `INTAKE_PAUSED` = `true`, redeploy; DM: `HOH: test while paused`; set it back to `false`, redeploy | While paused: no feed line, health shows `intakePaused: true`. After: the message is processed within 5 min, feed line appears. |
| E3 | 6.3 | H | Read `watchdog` in the last tick report and the "Needs attention" section | Nothing reprocessed unexpectedly, nothing abandoned. |
| E4 | 6.1 | H | Count messages stored vs feed lines plus acks in block A | Every message accounted for, with a reason where skipped. |
| E5 | 6.5 | H | Compare `sheet_stage` records with the sheet for block B rows | All match. |

## Tuning loop (runs through every block)

When a real message is handled wrongly, fix the cause, not the case:

| Symptom | Fix where |
|---|---|
| Noise reached a model, or a real ask was filtered | `config/noise.yaml` |
| Wrong client matched | Aliases in the client's Config row |
| Wrong department, priority or request type | `config/routing.yaml`, or a prompt example in `src/lib/llm/classify.ts` |
| Wrong board or list | Config row override, or `config/boards.yaml` |
| Sheet column not filled | Header alias in `config/sheet.yaml` |

Each fix: change, push, wait for the deploy, re-run the failed check. Record the decision in `docs/STATE.md`.

## Watch after the 2026-11-12 Neon change

The schedules did not change. What changed is that a quiet run does not open Postgres. After the deploy, on a stretch with no mail, no Drop message, no Slack event and no reminder due: Neon compute for project `delicate-king-60816111` should suspend (not sit at 0.25 CU). The tick JSON should say `idleCache: "on"`. `/api/health` should stay `ok: true` with `db.touched: false`. A real Drop message, a real mail, a real Slack event, and a reminder whose time has come should still land in the feed on the same schedules as before. `hub_status` should show poll times from the last few minutes, not from the last database write.

## Watch after the 2026-11-16 quiet hours

Monday to Friday 11:00 to 22:30 IST, nothing about the schedule changes. Outside that, including Saturday and Sunday, `/api/tick`, `/api/inbox-tick` and `/api/meet-tick` should answer `{ skipped: "quiet" }` except on UTC :00, :15, :30 and :45, and those skipped runs must not show a new query on Neon. After a quiet night the compute for project `delicate-king-60816111` should have spent about ten minutes of each quarter-hour suspended. The 10:00 IST post on a weekday still appears (its own cron at 04:30 UTC). If that cron misses, the 04:45 UTC tick posts it. A reminder due at 14:00 IST still posts at 14:00. A Drop message sent at 23:10 IST waits until 23:15.

## Watch after the 2026-11-13 fixes

- Sheet: `hub_status` → `sheet_sync_last.errors` empty on the runs after the deploy, with every client tab counted.
- Mail: proven in part, 13 Nov 12:44 UTC: 11 waiting mails looked at, 9 filed under Leicester MediSpa by their
  conversation, `mailsWaitingOnClient14d` 10 → 2. The last two (team mails to a person known only from his own
  mails) were filed by the third step's look at 16:15 UTC: `mailsWaitingOnClient14d` 0, queue clean. Still to see: the waiting question cards read "Client found from …". The next mail a team member
  sends to a client with the group in Cc, and the next reply in a conversation already filed, get no "which client?".
- Ideas: proven Monday 16 Nov, 10:00 India (`eod_last.ideas`): 25 cards posted, 116 older ideas kept on record, no
  errors, the day recorded. Still to see: no ideas post on Tuesday 17 Nov.

## Watch after the 2026-12-02 dev-bot hand-off (1.14)

Ships dormant; this proves out only once Arun grants the `gmail.send` scope, fills the Config addresses, and sets
`DEV_BOT_FORWARD=true`. Then, on real traffic (never a test message into a client channel):

- The first website/landing-page task for a wired client sends to the right `develop+…` bot, `clientsuccess.team@` on
  Cc, and leaves one `📨 Sent to the <client> <surface> dev bot…` line in that message's feed thread. `hub_status.devBot`
  shows `enabled: true`, the wired clients, and the send under `recent` with the right surface and address.
- The bot's reply on that thread, and any team reply on it, do **not** appear as new feed asks (the loop guard;
  `dev_bot_sends.gmail_thread_id` + the `develop+…` sender skip). Confirm in `recent_messages` that nothing from the
  thread was ingested as an ask.
- Surface judgement on live wording: an unclear request goes to the website bot (or the client's `dev_bot_default`); a
  client with a single bot uses it; an explicit website task for a client with only an LP bot leaves a "send by hand"
  line and sends nothing.
- Before the scope is granted (if the switch is flipped first by mistake): the thread line says the hub still needs
  permission to send and the task is left for the team — nothing lost, no crash.

## Exit criteria for the soak

- Every row in `docs/FEATURES.md` reads Live or Dropped. No row reads Built.
- Slack installed in every workspace from 0.2, or the remaining ones listed with an owner and a date.
- Every PM connected and answered by the hub from their own assistant.
- Health `ok: true`, queue errors empty, "Needs attention" empty.

## Handover (1 hour)

1. **Guide, one page per role**, written from the register: PM, team member, Arun. Rules included: the feed is the receipt; cards born in the hub are tracked; a hand-made card gets a row with its link; yellow means check me and whiten; move rows, never across tabs, never clear the link; Staging and Needs scope are the approval; `/task` when in doubt.
2. **Operations page for Arun**: health, the setup commands, add a client, add a Slack workspace, mint or revoke a key, pause intake, what "Needs attention" means and what to do, where the costs are logged.
3. **Team brief in PM Review**: what the hub is, the three rules, where the guide is. Each PM's MCP link sent privately.
4. **The register** as the final feature document, every row Live or Dropped.
5. **Post-launch list** with an hour each when wanted: weekly per-client digest, approval-loop nudges, auto-move Staging → To Do, board watcher for cards made in Pulp without a sheet row, platform alerts (ad disapproved, form down) creating cards by themselves.
