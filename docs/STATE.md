# MangoEyes Task Hub — current state

The full feature list, with status and the final-round checks, is `docs/FEATURES.md`. Keep both files current: a
feature is added or dropped there first, decisions and IDs are recorded here. Standing rule from Arun (2026-09-10):
nothing built may go unnoticed. Every feature appears in FEATURES.md, in the handover guide, in the handover message
and in any cost or summary document. `tests/features.test.ts` fails when an endpoint or module is not in FEATURES.md.

Read `docs/ARCHITECTURE.md` first for the whole system as it runs today; this file is the operational memory behind
it: what is decided (dated), the IDs, what is verified, what is open. `PLAN.md` holds the original design rationale.
Entries below are dated; a later entry supersedes an earlier one (for example the Intake space and the 5/60-minute
nudges described in older entries are gone: Drop space and 20 min / 1 h / 1 day / daily reminders since 2026-09-15).
Keep it updated with every change.

Last updated: 2026-12-02 (the Grok dev-bot hand-off: a website/landing-page task from a client channel is emailed in real time to that client's Grok bot, client-success on Cc, so the bot previews on the email thread as today. Ships dormant behind `DEV_BOT_FORWARD`; needs the `gmail.send` scope and the Config addresses. 16 Nov: Neon suspends outside work hours. 13 Nov: sheet quota, Monday ideas, team mail client. 12 Nov: Neon stayed awake. 5–6 Oct: group mail, meeting client; `CLAUDE.md` is the entry point).

## Decisions finalised

- **2026-12-02, the Grok dev-bot hand-off (Arun; 1.14 in FEATURES):** MangoEyes builds each client's website and landing pages with that client's own Grok bot, reached by email at a `develop+<tag>@mangoeyesagency.com` address (the `develop@` mailbox routes by the `+tag`). The team used to copy a client's Slack/email requirement into an email thread with the right bot by hand, which meant waiting for the bot's scheduled mailbox scan — not real time. Decided: the hub does that copy itself. When a message from a client channel (Slack, email, Chat DM/Drop) produces a **task** that is dev work — it routes to the `dev` department, or its words name a website or a landing page — and that client has a bot wired in Config, the hub emails the bot the client's own words verbatim plus the source link, **always Cc'ing the client-success team** (`clientsuccess.team@`, override `DEV_BOT_TEAM_CC`), so the bot previews and gets approval on that thread exactly as before. The send is automatic and does not wait on the feed (Arun: "I don't want to be dependent on the feed"); the bot's own preview/approval is the gate; the hub only drops one record line in the message's feed thread. **Surface:** explicit words decide website vs landing page (`landing page`/`LP`/`campaign page` → lp; `website`/`the site`/`homepage` → web); when unclear the client's `dev_bot_default` (blank = website, Arun's choice: an unnamed surface is more often the main site, and a wrong guess is caught on the preview thread); a client with only one bot wired gets that one; an *explicit* surface with no bot is left for the team to send by hand, never rerouted to the other bot. **Additive:** the manual path and the normal hub flow (proposal, card, sheet) are unchanged. **Loop guard:** the hub's own hand-off mail (the team group on Cc is an intake address), the bot's replies (`develop+…`/`develop@` senders) and every reply on a hand-off thread (`dev_bot_sends.gmail_thread_id`) are skipped by the mail reader, so an acknowledgement is never read as a new ask. **Confirmed bot addresses (from mail each bot has actually sent):** Abela web `develop+abela-web@`, Abela lp `develop+abela-lp@`; HC MedSpa web `develop+hcmedspa-web@`, lp `develop+hcmedspa-lp@`; Dr Tanov web `develop+drtanov-web@`, lp `develop+drtanov-lp@`; HOH web `develop+hoh-web@`, lp `develop+hoh-lp@`; TED web `develop+ted-web@`, lp `develop+ted-lp@`; LMS lp `develop+lms-lp@`; Dr Anil lp `develop+dranil-lp@` (all `@mangoeyesagency.com`). **No website bot, so not wired on the web side:** LMS and Dr Anil (their websites are WordPress, built by hand), and The SKIN Firm (no bot at all); those keep the manual path. **Dr Tanov is fully wired (web + lp):** `develop+drtanov-web@` is the Grok bot for Dr Tanov's new **Vercel** website, which is being built now (the old WordPress site is separate and is being migrated away; the bot is for the Vercel work, confirmed by Arun 2026-12-02). Not wired for the Claude `add_request` path or meeting notes. **Code:** `src/lib/devbot.ts` (eligibility, surface, address, send, record line), `src/lib/gmail.ts` (`sendMail` on a `gmail.send`-scoped JWT, `isDevBotAddress`, `isDevBotThread`, the reader's loop guard), hooked in `src/lib/pipeline.ts` after the proposals post, Config columns in `src/lib/sheets.ts`/`db.ts`/`types.ts`, table `dev_bot_sends` and three `clients` columns in `db/schema.sql`, `hub_status.devBot`. **Rollout (dormant until Arun does three things):** (1) grant the service account's domain-wide delegation the `https://www.googleapis.com/auth/gmail.send` scope in Google Admin (OPS.md); (2) fill `dev_bot_web`/`dev_bot_lp`/`dev_bot_default` in the Config tab for each wired client; (3) set `DEV_BOT_FORWARD=true` in Vercel. Until all three, nothing sends. Cost: no model call (surface detection is deterministic); only the Gmail sends.

- **2026-11-16, the database may suspend outside work hours:** The 12 Nov quiet path still opened Postgres on every cron (schema check, Pulp poll, reminders, heartbeat), so Neon never got five idle minutes and the Launch compute stayed at 0.25 CU day and night, about $20 a month. Decided: Monday to Friday 11:00 to 22:30 IST (05:30 to 17:00 UTC) the three crons behave exactly as they do now. Outside that window, including all of Saturday and Sunday, `/api/tick`, `/api/inbox-tick` and `/api/meet-tick` return before any Postgres call and before any runtime-cache read that falls back to Postgres, except when the UTC minute is :00, :15, :30 or :45. `/api/eod` is unchanged (04:30 UTC, Monday to Friday, 10:00 IST). That minute is outside the new work window, and so is the Gmail daily requeue (`getUTCHours() === 4 && getUTCMinutes() >= 30`). Both still run: eod is its own cron, and the tick still enters at 04:30 and 04:45 UTC, which is the requeue and the first catch-up after 10:05 IST. Reminders due inside work hours still post on the minute. A reminder, a Drop message, a mail or a meeting note outside work hours waits at most 15 minutes. The window is `src/lib/quiet-hours.ts`. `QUIET_START_UTC` and `QUIET_END_UTC` (`HH:MM`, default `17:00` and `05:30`) move the clock. Weekends stay outside either way. Health and the 10:00 brief allow a heartbeat of 20 minutes outside work hours, so a 15-minute gap is not reported as a stopped reader. Expected saving: about two-fifths of the compute, roughly $8 a month off the $20, because a query every 15 minutes lets Neon suspend for about ten minutes of each quarter-hour.
- **2026-11-16, a read tool for asks nobody picked up (Arun: "is there any client demand which is not touched?"):**
  the existing tools showed only proposals still waiting; an ask that expired after five working days with nobody
  deciding was visible nowhere. Added `asks_without_card` (`asksWithoutCard` in `hub.ts`): task asks with status
  `proposed` or `expired` and no task row, per client and window, with `likelyCard` from the card match; "No card"
  answers only on request, because a person decided those. Read only, no model call, nothing posted. Built without
  a separate go because the check Arun asked for could not be made without it. `client_summary` carries the same
  list for the last 60 days (`asksWithoutCard60d`): a session that connected before a deploy keeps its old tool list
  and cannot call a tool added after it, but it can call the tools it already knows.
- **2026-11-13, three faults fixed at the root (Arun: "fix everything right now"):**
  (1) *Sheet read quota.* `sheet_sync_last` showed "Quota exceeded … Read requests per minute per user" on the tabs
  last in the alphabet, every ten minutes. Cause: the fingerprint read every client tab (tab list + rows, two requests
  a client) and the mirror then read them all again (tab list + header + rows), about 85 requests in one minute
  against Google's 60; with errors the fingerprint was never remembered, so the full run repeated every time. Now one
  run is two requests: the tab list (kept two minutes) and one `values.batchGet` for every client tab
  (`readClientTabs` in `sheet-sync.ts`, `tabsRows` in `sheets.ts`); the fingerprint and the mirror use the same rows.
  On a quota error the run reports it and stops; on any other error it falls back tab by tab.
  (2) *Monday's ideas.* The post made one card for every undecided idea ever raised; past about sixty Chat refused
  the rest, the run threw, `ideas_last` was not written, and a partial ideas thread was posted again every weekday.
  Now at most 25 cards (`IDEA_CARDS_MAX`), the newest of the last four weeks (`IDEA_FRESH_DAYS`), 300 ms apart; the
  older ones stay on record and are named in one closing line; a failed card stops the run, is reported, and the day
  is still recorded. Decided without asking because the alternative (sixty-plus cards) cannot be posted at all.
  (3) *Team mails on "which client?".* A team member writing to a client with clientsuccess.team@ in Cc has a staff
  sender, so the sender said nothing about the client. Now the recipients do (`clientFromRecipients` in `resolve.ts`,
  `outsideRecipients` in `gmail.ts`): To and Cc without staff and intake addresses, each by Config domain or known
  Slack person; exactly one client, else the hub asks as before. `raw.gmail.cc` is stored from now on. One-time job
  `mail_recipients` re-runs the waiting mails of the last 14 days where a client is now clear and turns their
  question card into one line.
  *Second step, same day.* After the first deploy 10 mails still waited: one Leicester MediSpa conversation ("Jaishri -
  Clinic 08/10") where the client's owner writes from another company's address (sav-eco.com) and the team replies to
  him; older rows had no Cc stored. Added `clientFromMailHistory` (`gmail.ts`): the mail's Gmail thread when every
  filed mail of it belongs to one client (`mail_thread`), else, for a sender outside the team, their own earlier mails
  when two or more are all filed under one client (`past_sender`). Order of the chain: subject/note prefix → sender
  domain → known Slack person → recipients (team mail) → thread → sender's earlier mails → first lines of the text.
  The job now covers client mails too, runs again after a client pick on a mail (`afterMailClientPick`), is kicked
  once under a settings key, and writes its counts to `mail_client_rerun_last`; `hub_status` shows them and
  `mailsWaitingOnClient14d`. Live result, 12:44 UTC: 11 looked at, 9 found (the Leicester MediSpa conversation),
  two asks from it proposed.
  *Third step.* The two left were team mails addressed to that same owner (one in a new conversation, one the weekly
  lead report): he is in no Slack workspace, so the recipients said nothing. A recipient is now also recognised from
  their own mails (`knownMailSenders`: an outside address with two or more mails, all filed under one client). The
  one-time kick key is `mail_client_rerun_3`. Live result, 16:15 UTC: 2 looked at, 2 found; `mailsWaitingOnClient14d` 0.
- **2026-11-13, every way a card can be made, and the whole past (Arun: "a professional setup, nothing skipped"):**
  the 12 Nov catch-up tied 32 of 701 asks, and that undercounted the past. Arun named two scenarios: the card made by
  any other mode (by hand, another tool), and the card made through the Task Hub connector in Claude, both while the
  ask sits in the feed. Found in the code for the second one: a request filed through Claude that repeated a waiting
  ask was answered "no card yet, tap Create card" and made nothing (same words), or was folded into the waiting ask
  with no card (classifier), or made a second ask and left the first waiting (other words). Decided: (1) filed through
  Claude and the ask is waiting or expired → the card is made for that ask with Claude's details, its proposal card
  becomes the outcome line, Claude gets the link; (2) recognised only afterwards → the waiting ask is folded into the
  Claude card (`merged`, `system:made_in_pulp`, undo button) or the person is asked; (3) a card made after a "No card"
  tap or after expiry is tied in the record, feed untouched; a likely card on a closed ask is `likelyCard`; (4) the
  whole history once, record only: expired and "No card" asks since 22 Sep against all of the client's hand-made cards
  in the window, 500 calls at most on the cheap model, counts in `hub_status.cardMatch.history`.
- **2026-11-12, a card made outside the feed closes its waiting ask (Arun):** Arun asked what the hub knows when the
  team makes a card in Pulp by hand, or with another tool, instead of tapping Create card. Answer then: the card was
  mirrored and got its row, but nothing tied it to the ask, so the record said "waiting for a decision" while the work
  was already carded. Decided, with cost as the condition ("nearly a free tool"): (1) the hub understands meaning, not
  wording, so the judgement is a model call, but only when a hand-made card and a waiting ask of the same client exist
  together, and never when the ask's link or id on the card, or an identical title, already proves it; (2) the call
  runs on the cheapest current model (`claude-haiku-5-5`, $0.10 / $0.50 per million tokens; `LLM_MODEL_MATCH`
  overrides; if the API rejects that model the hub's own model answers once), with a ceiling of 40 calls a day;
  (3) nothing runs on a schedule and nothing opens Postgres on its own: the triggers sit on the board read's changed
  path and on the storing of a new proposal, and the work is a queue job; (4) certain → closed by the hub with a line
  that names the card and a button that undoes it; likely → a question with two buttons; the hub never decides a
  likely match alone; (5) what already exists is handled once: a catch-up over every waiting ask and every ask expired
  since 22 Sep, 300 calls at most, posting nothing new; (6) the cost is visible: `hub_status.cardMatch`.
  Expected cost at today's volume: a few cents a month, and a few cents once for the catch-up.
- **2026-11-12, the database may suspend when nothing is happening (Arun):** Neon billing showed the Launch compute at 0.25 CU every hour of November, about $20 a month, with scale to zero already on and only the main branch. Neon suspends about five minutes after the last query, so something was querying at least that often, day and night. It was not a connection pool: the app already uses `@neondatabase/serverless` over HTTP, one query at a time, nothing held open. It was the schedules. `/api/tick` every minute read the schema hash, upserted every client, re-queued old mail skips, selected the queue, selected and stamped every due Pulp card, selected reminders, selected the morning-post flag, and wrote `tick_last`, whether or not anything had changed. `/api/inbox-tick` wrote `chat_inbox_last` three times a minute. `/api/meet-tick` every five minutes read reader cursors and wrote `meet_poll_last` before it knew whether a new notes doc existed. `/api/health`, which the uptime monitor calls, ran several counts on every ping. Decided: the crons keep their schedules (Drop still every 20 seconds, mail every minute, Pulp on the same rotation, reminders at the minute they are due, the 10:00 post at 10:00). What they remember between runs (next job, next reminder, board fingerprints, the card lists, the poll heartbeats) lives in the Vercel Runtime Cache (`src/lib/idle.ts`), which is not Neon. Postgres is opened when a row changed, a job or a reminder is due, the morning post is due, or six hours have passed since an empty queue was last confirmed. An empty queue confirmed only every six hours is what lets the compute suspend; a lost cache write cannot hide a job for longer than that. Proposals close when the oldest one reaches five working days (and still at 10:00), not every ten minutes. `/api/health` without a query string does not open Postgres. `?deep=1` does. Where the runtime cache is missing, `idleCache` in the tick JSON is `off` and every check hits Postgres as before. The connection string prefers a `-pooler` host when both are set. No Neon or Vercel setting was changed.
- **2026-10-06, mail through the group was dropped as bulk (Vishnu):** Vishnu saw that most mails copying
  `clientsuccess.team@` (taskhub@ is a member, so it is in Cc whenever the group is) got nothing in the feed. Found
  through `recent_messages`: the hub read every one of them (62 in the week), but 42 were skipped as `bulk_precedence`
  before any model call. Google Groups stamps the copy it redistributes with mailing-list headers (`Precedence: list`,
  `List-Id: <clientsuccess.team.mangoeyesagency.com>`, `List-Unsubscribe`, `Mailing-list`), the marks the newsletter
  rule of PLAN §4d looks for; and since Gmail keeps one copy per Message-ID, a mail sent straight to taskhub@ carries
  them too whenever the group's copy landed first. The 30 Sep proof ("a reply with no ask shows as no_ask") never ran:
  the mails that did reach the model were the ones whose direct copy won the race. Decided: a mail whose To, Cc,
  Delivered-To, List-Id or Mailing-list names one of the hub's groups is never a newsletter (`viaIntakeGroup` in
  `src/lib/filter/noise.ts`); the no-reply sender and auto-reply rules still apply through the group; a real newsletter
  someone copies to the group reaches the model and is quiet. The mail poll's self-heal re-runs once the group mails
  dropped in the last three days (`RETIRED_SKIP_REASONS` = staff_outgoing, bulk_precedence), the same way the 30 Sep
  fix re-ran the staff-outgoing drops: a reply with no ask stays quiet, an ask becomes a task to confirm addressed to
  the sender. Older drops (30 Sep to 3 Oct, 18 mails) are left as they are: their threads have moved on. One test.
- **2026-10-05, a meeting's client is set only with certainty (Vishnu):** the feed showed "Swathi / Vishnu · HC MedSpa"
  for a call with The SKIN Firm's Swathi and Dr Naren (their 30-day notice). The title and the attendee list named no
  client, so the Meet reader took the sorter's guess as the client, and the meeting, its two decisions and its idea
  went into HC MedSpa's record. Decided: the sorter's answer is never a meeting's client. A client is set from the
  call's title, an attendee's address, a client person the hub knows (the client's Slack workspace members and the
  senders of its Slack messages, matched by name in the title, the Invited line or as a transcript speaker), or, for an
  internal call, only team members speaking plus the sorter's "MangoEyes". Otherwise the headline reads "client
  unclear", nothing is filed under any client, the action items are held, and a "Which client?" card with the guess
  sits in the thread; the pick (or a typed name there) files everything and releases the action items
  (`refileMeeting`). An item carries its own client only when its words name one. The past records are repaired by
  the hub itself, a dozen meetings per Meet poll, each once (`meet_client_repair`, `meet_client_check:<id>`), silent
  in the feed (Vishnu, same day: "don't send any feed message for the corrections"): a certain fact that names
  another client re-files the meeting in the records and on its existing headline, nothing posted; a meeting whose
  client was only a guess is left as it is and noted in its check row (`guess: true`), since asking would be a feed
  message; a no-notes record is left. Nothing is deleted; cards made
  earlier keep their Pulp label and the thread says how many. The repair's first run (17:00 UTC, the version before
  "no feed message") flipped nine past meetings to "client unclear" and posted a card in each thread; the hub undid
  that itself on its next poll (`undoFirstRepairBatch`: cards deleted, clients and headlines restored, `undone` on
  `meet_client_repair`). Module `src/lib/meet-client.ts`; 12 tests.
- **2026-09-15, soak decisions (Arun):** one Staging list for every card, no Needs scope gate (`gated` off in
  `config/routing.yaml`); no client or internal boards, every card on a department board; one MCP key per Claude
  account, the hub asks who is filing ("Anuj via Claude-Arun"); the kill switch stays untested until ever needed;
  Slack checks wait for the first real client message; the feed is one line per message with everything else in the
  thread. Bug fixed the same day: a sheet row with a card link but a blank Task cell was skipped by the mirror (now
  mirrored, title filled from the card). Added: `from`/`to` calendar days on every MCP look-back tool. Handover:
  `docs/GUIDE.md` (one page per role), `docs/OPS.md` (operations), `docs/TEAM-BRIEF.md` (the message for the feed),
  `docs/POST-LAUNCH.md` (what is left to watch and what could come next).
- **2026-09-30, old meetings flooding the feed after the Drive change (Arun):** reading as every team member met the
  three-day window, so 38 docs were found and 27 old meetings started appearing two per run. Decided: a Drive view
  counts from the hub's first read of it (`meet_reader_since:<email>`, set on the first successful read), never
  earlier; the global `meet_since` watermark stays. On deploy every current view gets its first-read stamp, so the
  pending backlog stops and a new team member's Drive never brings old meetings. `meet-check` still lists the whole
  14-day window for diagnosis. Threads already posted for old meetings stay in the feed; nothing is deleted.
- **2026-09-30, a client's mail asked "which client?" (Arun):** fatima@hcmedspa.com wrote to the team with the group in
  Cc; the Config row for HC MedSpa carries no email domain, so the sender's domain matched nothing. The Config column
  still works, but the hub now also knows client people from their Slack workspaces: a mail sender is matched by exact
  address, or by a private domain seen on one client's people only (public domains such as gmail.com never count;
  a domain shared by two clients is not clarity). `clientFromKnownPeople` in `resolve.ts`, used by the mail reader.
- **2026-09-30, Meet notes without folder sharing (Arun):** Meet kept creating new folders in organisers' Drives, so
  folder sharing with the service account never caught up. Arun added the scope `drive.readonly` to the hub's
  domain-wide delegation entry in Google Admin. The hub now reads Drive as each team member with a work address (team
  record from the Pulp boards, plus the mailbox owner), one query per person every 5 minutes, read only; file ids dedupe
  across people and `meetings.drive_file_id` keeps a meeting read once, so docs read earlier through shared folders are
  never read again. The service account's own Drive view is gone; shared folders may stay or go. A person the hub cannot
  read as is named in `meet_poll_last.errors` and on `meet-check`, with the Admin step spelt out. First run: 38 docs
  found; seven board members' addresses were not Google accounts ("Invalid email or User ID"), first mislabelled as the
  missing scope: now told apart, set aside for a day (`meet_reader_off:<email>`) and listed as skipped, never an issue.
- **2026-09-30, mail copying the hub's group (Arun):** the hub is a member of `clientsuccess.team@mangoeyesagency.com`,
  which the team keeps in Cc on client threads. Found: a team member's mail that only copied the hub was dropped as
  "staff outgoing" (rule of 14 Sep), the group was not known as the hub, and the mailbox search relied on Gmail's
  reading of "to:". Decided: (1) the group is an intake address (`email_intake_groups` in `config/noise.yaml`) and the
  search names To, Cc and Delivered-To; (2) the staff-outgoing rule is retired, a team member's mail is read like
  anyone's; (3) to keep the team from being flooded, a mail with no ask is recorded and posts nothing, and a mail for an
  unknown client is asked about only when it holds an ask (one extraction before the card). What reaches the feed from
  mail: a task to confirm, a reminder, an idea, a rule, an unhappy client, or a "which client?" question with an ask
  behind it. Mails dropped as staff outgoing in the last three days are re-run once.
- **2026-09-30, five cards in one thread all carried the same "HC MedSpa rules" paragraph (Arun):** a team member's
  email listed the clinic's own Lead Pipeline process under "Process rules"; the extractor sorted eight lines as client
  rules, and the proposal card printed a client's rules on every card. Decided: (1) the confirmation card in Chat
  carries no rules; the person deciding needs the task; (2) on the Pulp card the rules sit at the bottom under their own
  heading, "How <client> wants us to work (standing rules, not part of this task)", apart from the ask; (3) a rule is
  an instruction to MangoEyes on how to work with the client; the client's own process, even under a heading called
  "rules", is a note (extract prompt and schema); (4) the eight HC MedSpa rules from that email deleted (one-time
  statement in `db/schema.sql`). The 📌 thread line stays: one line when a rule is said.
- **2026-09-30, a Slack ask sat with no outcome for an hour and the watchdog never touched it:** the watchdog's
  "already queued" check matched any pending queue job carrying the message id, and every client Slack message carries
  reply-check jobs for a day, so no client Slack message that died mid-run was ever retried. Fixed at the root: only a
  queued `process_message` re-run counts. Sibling: nothing said why the run had died (the Slack handler keeps only the
  last event), so a run that dies now writes `lastError` and `failedAt` on the message, and `hub_status` shows them
  under `stuckMessages` with the retry count. The watchdog re-runs such a message three times, then marks it failed
  with a feed line, as designed on 15 Sep. The recorded reason then showed why the run died: the model had answered
  kind "explanation" for a client's question, and the format sent to the model describes an option list but cannot
  enforce it, so the strict parse threw the whole answer away, six times. Every option list the model fills now falls
  back to its safe value (note, neutral, general, P3, discussion, agency) and the extract prompt names the five words;
  `tests/llm-schema.test.ts` proves the fallbacks and that the lists still reach the model.
- **2026-09-30, the 10:00 post was still 101 items (Arun):** the 47 "on Heena" were not Staging cards but meeting to-dos
  from her meetings of 25–29 Sep that nobody tapped, made under the old rules. Decided: (1) proposal expiry runs in the
  minute loop every ten minutes, not only at 10:00, so dead proposals leave the feed the same hour; (2) a hub card
  still sitting in any list named Staging is dead (no Staging since 22 Sep): archived for the hub, its request closed;
  the 16 cards on Staging lists the team had not archived stop counting. The morning list holds only live proposals,
  reminders due, clients waiting in Slack, cards waiting for a label, and overdue hub cards touched within 60 days.
- **2026-09-30, the first morning after the audit:** four faults seen in `eod_last` and fixed at the root the same hour.
  (a) A comment placed inside the board-mirror insert's SQL text broke every new-card import overnight ("syntax error
  at or near card"): removed, with a note that nothing but SQL goes in that template. (b) The morning list named
  "heenamangoeyesagency": older meeting requests carry the organiser's email as sender; names now come from the team
  record. (c) Proposals made under the old rules (before 29 Sep 17:30 UTC) close at the next run whatever their age,
  since they are mostly meeting follow-ups that would not be proposed today (`OLD_RULES_BEFORE`). (d) The per-card poll
  ran out of time: archived cards left the polls only after seven days and each forced a board-lists re-read; now they
  leave at once and a board's lists are force-read at most once a minute.
- **2026-09-29, the owner's audit, all eight points built (Arun: "cover everything in order"):** (1) meeting
  follow-ups (calls, syncs, look-intos) are listed, never proposed; each meeting proposal is addressed to the organiser
  (`src/lib/team.ts` maps the notes doc's owner email to a Pulp member and their Chat account from the Drop messages).
  (2) A proposal unanswered for 5 working days expires in the morning run (`status = 'expired'`, card replaced by one
  line, "create" revives). (3) A Slack proposal is addressed to the team member the client tagged (`proposal.askedName`).
  (4) Board-import dates fixed (Done cards dated by their last move; one-time repair in `db/schema.sql`), overdue
  counts only cards touched in 60 days. (5) Two asks with the same title in one message are one proposal. (6) Urgent
  needs an urgency word, tone never sets P1, the 4-hour due lands in working hours (`workingHoursFrom`). (7) Cards on
  an archived list, closed or deleted are archived for the hub (`pulp.cardArchived`, `markCardArchived`): the 97 old
  Staging cards Arun's team archived stop counting, and deleted cards stop being polled. (8) Removed: the Chat `/task`
  dialog, client board overrides, the Slack review surface (`REVIEW_SURFACE`, `SLACK_REVIEW_CHANNEL` no longer read),
  the `scope` board entry; the scope-gate code stays inert (`gated` set nowhere). Left alone on purpose: the feed lines,
  the Drop space, reminders, ideas, the board mirror.
- **2026-09-29, MangoEyes' own tasks from the Drop and the DM (Arun asked):** internal work is a client like any other
  (Config row `mangoeyes`, scope internal, tab "MangoEyes"): meetings already filed it, but typed text could not, since
  the resolver skipped internal on purpose (a client saying "thanks MangoEyes" must not become internal). Now the
  prefix "MangoEyes:" or "internal:", or the bare word as an answer, files under MangoEyes; a passing mention still
  never does; the "which client?" dropdown lists MangoEyes last. Cards carry the label MangoEyes, rows go to its tab.
- **2026-09-29, an .m4a voice clip failed to transcribe (seen in hub status, 25 Sep):** the length estimate treated every
  non-MP3 file as 2 KB/s Opus, so a 37-second AAC clip counted as 147 s, skipped the v2 recogniser (60 s sync limit),
  and v1 cannot decode AAC. Fixed: the estimate is by format (`estimateSeconds`). First run of the morning catch-up the
  same day: brief posted by the minute loop at 16:28 India with 69 items waiting (63 on the PMs, mostly meeting
  to-dos nobody confirmed), 9 ideas posted with cards; 8 hand-made video cards wait for a client label.
- **2026-09-29, the 10:00 post left no trace (Arun):** Monday 28 Sep passed with nothing in the feed, and the hub could
  not say whether `/api/eod` had run: the route recorded nothing. Fixed at the root: the run lives in
  `src/lib/morning.ts`, records `eod_last` (shown in hub status and health), the minute loop runs it itself from 10:05
  India when nothing is recorded for the day, and a missed Monday's ideas are posted on the next morning
  (`ideas_last`). What should have appeared on 28 Sep: the Today line if anything was waiting on a named person, and
  the ideas line with one card per open idea (ideas have been collecting since 16 Sep).
- **2026-09-28, every card that reaches To Do gets its sheet row, hand-made or not, PMs board included (Arun):**
  now that a card is only made once a person confirms it, nothing floods the sheet, so: the PMs board writes rows like
  every board (`sheet: manual` removed from `config/boards.yaml`, still understood by the code); a hand-made card on any
  board gets its row from the board mirror once it sits in To Do or any later list, with the client from its label or
  title; a card without a client label waits, marked "Waiting for a client label before its sheet row", listed in the
  Today brief for the PMs, and gets its row on the first pass after the label appears: never skipped. Only cards
  created from 2026-09-28 (`HANDMADE_ROWS_SINCE`); the 900-odd older hand-made cards stay as they are. After the row
  the task is tracked as a sheet-linked card (origin `sheet`), so Status follows within two minutes.
- **2026-09-28, a repeat of a proposed task, and a near-miss client name (Arun):** a Drop message "Client: HC Medi Spa"
  named nobody (no exact alias) and took the thread's client, Leicester MediSpa; its repeat got a 🔁 line "noted on its
  card" with no link, because the matched task was only proposed. Fixed at the root: typed text gets the same fuzzy
  suggestion as a voice note, and the thread's client or a sender's hint never overrides a text that points at another
  client (the hub asks). The 🔁 line for a proposed task says "no card yet: @who still has to tap Create card · open its
  thread". Claude's search_tasks now lists proposed tasks (origin `proposal`, "Waiting for a decision"). Config to
  clean on Arun's side: the row "Lester Medispa" (no sheet tab) duplicates Leicester MediSpa; aliases "LMS" for
  Leicester and "HC Medi Spa" for HC MedSpa would make both exact.
- **2026-09-23, the hub reads the whole boards (Arun):** a PM asked Claude for the HBOT videos on the Video Sprint board
  and the hub had none, because it mirrored the sheet, not the boards. Now every five minutes each board in
  `config/boards.yaml` is read in one call (`GET /boards/{id}/cards`) and every card nobody else tracks is kept as a task
  with origin `board` (title, list, labels, assignee, due, client from a label or the title). Reads only; the sheet and
  Pulp are never written from it; hub cards and sheet-linked cards keep their per-card polls; a mirrored card that
  gets a sheet row moves to the sheet's tracking. Cost: seven board reads every five minutes (about 2,000 requests a
  month, against the per-card polls' 90,000). Open point: the board read is capped at 1000 cards and the Development
  board is bigger; on a capped board nothing is archived, and `board_mirror_last.sample` in hub status shows the
  fields Pulp returns (labels, members) so the mapping can be checked on the first run. `tasks.labels` added.
  First live run: the SEO board alone took 84 s (947 cards inserted one round trip each) and the other six boards
  waited for the next five-minute run. Fixed at the root the same hour: one insert statement per 300 cards, and the
  run is marked started before any read so a run cut off by the function's limit could never repeat every minute.
  Four boards are past the 1000 cap (SEO, Writers, Development, Video). Tried live and not accepted by Pulp:
  `?offset=`, `?page=`, `GET /lists/{id}/cards`; the probes were removed. Pulp is MangoEyes' own tool, so the fix is
  there (a higher cap or a paging parameter, open with Arun); until then a capped board is read as the 1000 Pulp
  returns, which includes the recently made and moved cards, and nothing is archived on it. Closed cards are dropped.
  Labels name clients loosely ("House of Health (HoH)", "HOH - House Of Health", "TED (The Eye Doctor)"): matched by
  whole-word name or alias inside the label; a card mirrored without a client gets one on the next pass.
  Sibling: a label "P1 Task" now counts as P1 (was exact "P1" only). Seen on the SEO board: labels carry the week
  ("Week 30"), the priority ("P1 Task") and the client ("HOH"), so week-wise questions answer from labels.
- **2026-09-23, cards from Claude need no feed tap (Arun):** a card filed through Claude carries every decision already
  (who asks, client, the ask, assignee; department, priority, due when said), so it is created at once in To Do,
  assigned, sheet row written; the feed shows the line and the outcome, no card with buttons. One confirmation, in
  Claude. New MCP tool `people` lists the assignable names.
- **2026-09-23, a reminder's day is never a guess (Arun):** the proposal card gets a fifth dropdown, Remind me on (tomorrow
  by default), used by Remind me instead; "remind me" with no day means tomorrow at 10:00, said in the line. Two days as a
  silent default was dropped.
- **2026-09-22, five kinds and the proposal card (Arun, locked item by item):** the team said the hub was turning
  everything into cards (80 Staging cards in a week, about half scheduling, access, feedback, conversation, internal
  meeting items). Locked: (1) a card is proposed only when someone on the team has to produce something; every item is
  exactly one of task / reminder / idea / rule / note. (2) The proposal is a card in the feed thread with four visible
  dropdowns (Department, Assign to, Priority, Due), pre-filled and changeable, and three buttons: Create card (straight
  to To Do, assigned, sheet row written), Remind me instead (a reminder for the person who tapped), No card. The card is
  replaced by the outcome line; unanswered proposals sit in the brief. No Staging list any more; old Staging cards
  still work by drag. (3) Reminders only when a team member asks ("remind me", "chase"): to them, at that time, @mention
  and a Done button, every morning until Done; a client never gets one. (4) Urgent words give P1 and the 4-hour due;
  priority and due show on the card. (5) Ideas come back every Monday 10:00 India, one line to the PMs ("Decide which
  become tasks"), one card per idea with Make it a task / Not now; undecided ideas return with their age. Client
  rules are stored and printed on that client's cards, nothing more. (6) The daily brief moves to 10:00 India, Monday
  to Friday, lists only what a named person must do today, @mentions them, and posts nothing when nothing is waiting.
  (7) Internal meetings are not a special case: the thread reads In short / Decided (decisions written onto existing
  cards) / To do (proposal cards) / Also raised. (8) Wording rule for every line: who it is for and what to do, in the
  team's words, the action on the button in full. Abigail Chapman is the appointment setter and does not use Pulp.
  Tables added: `reminders`, `ideas`, `client_rules`; `requests.kind`, `requests.status = 'proposed'`,
  `messages.sender_user` (the Chat account for @mentions). Cron `/api/eod` now 04:30 UTC Mon–Fri.
- **2026-09-21, no reactions in Slack (Arun):** the hub used to put a 👀 on every client Slack message it read (🔁 on a
  repeat, 🔗 on a follow-up) as a silent receipt; a client saw "Task Hub reacted with :eyes:". Removed: the hub writes
  nothing at all in a client workspace. The `reactions:*` scopes stay in the app so no workspace needs reinstalling.
- **2026-09-18, weekends (Arun):** Slack reply reminders keep running on Saturday and Sunday, unchanged. Considered
  and decided against: holding weekend reminders until 07:00 London on Monday. Reason: the team ignores Slack on the
  weekend and will ignore the feed the same way, but an urgent client problem must still reach someone; and the 🔴
  day-old lines are Monday morning's list of what is still unanswered. Holidays: not handled, by decision, for now.
- **2026-09-18, Vercel cost (Arun):** nine live days used about the whole 20-dollar Pro credit, most of it the hub and
  Pulp. Cause: the minute function fetched every hub card from Pulp one after another (about 80 requests a minute) and
  so lived most of every minute, and Vercel bills every second a function is alive; the Drop reader idles 45 s a
  minute for the 20-second pick-up. Arun's budget: about 12 dollars a month, speed kept where it is felt. Done: cards
  fetched ten in parallel; Staging cards every minute, other hub cards and hand-made cards every 2 minutes; Drop
  space unchanged at 0/20/40 s; function size to Basic (Arun's click in Vercel). Expected 8 to 10 dollars a month;
  `pulp_poll_last.tickSeconds` in hub status shows the loop's life. Not done, kept for later: Google Workspace Events
  push for the Drop space (no polling at all, instant pick-up, needs admin scopes).
- **2026-09-18, headlines (Arun):** a feed headline says what the thread is about and nothing more: client, what
  happened, source. Titles, the sender's words, card links, tagged names, tallies and counts live in the thread. Every
  headline shape changed: `🆕 *HOH* · new task · Dev · Slack, Dr Mehta` (`🔴 … · P1 task`, `… · 3 new tasks, one P1`),
  `🔁 *HOH* · update to a task · …`, `ℹ️ *HOH* · noted, no task · …`, `⚠️ *HOH* · client unhappy, reply needed · …`,
  `❓ *Which client?* · Task Hub, Arun`, `💬 *Abela* · no reply for 20 min · Slack`, `📝 *Introduction Call* · TED · 15 Sep`
  (tally and notes link are the first reply, rewritten as jobs finish), `📋 *Daily brief · Mon 14 Sep*` (counts open the
  thread). Reason: the headline carried the whole context and the thread repeated it. The rule applies to every future
  feed line. Kept in the headline on purpose: the client name (how the feed is scanned) and the P1 mark.
- **2026-09-18, `main` branch (Arun):** the repository now has a `main` branch, created from the working branch at the
  PMs board commit. Work continues on `claude/mangowise-task-automation-3qnd3k`; a finished change is merged into `main`.
  Arun switches GitHub's default branch and Vercel's Production Branch (project `pm-tasks` → Settings → Git) to `main`;
  until then Vercel still deploys the working branch.
- **2026-09-18, PMs board (Arun):** asks that belong to no department (general: coordination, follow-ups, "share the
  document") and MangoEyes-internal items go to a **PMs** board, where a PM decides what they are; the Development board
  is no longer the catch-all. Pulp's API has no board creation, so Arun created it by hand the same day, named
  **"PMs - Board"** (`config/boards.yaml` uses the exact name). Rules that came with it: (1) a card on the PMs board gets
  **no sheet row from the hub** (`sheet: manual`); the drag out of Staging is still the approval, and the PM adds the row
  by hand when wanted, after which Status follows the card like any hub card (the mirror adopts the row within 10
  minutes and fills a blank Task cell from the card title). (2) **Moving a card to another board counts like any drag
  out of Staging**: Development Staging → Writers To Do, or PMs Staging → SEO To Do, writes the sheet row at once with
  the department of the new board; only moves within the PMs board's own lists write nothing. A card with a row keeps
  it whatever board it moves to; rows are found by card id, so the board part of the link may change. The hub puts the
  `Task Hub` and client labels back on the new board. Sibling fixed on the way: approval from the feed thread ("yes")
  now moves the card to the department's default To Do when the client has no board override (before, only overrides
  moved it).
- **2026-09-17, nothing runs silent (after the first two live days):** the Meet reader had stood still for a day
  inside the minute loop (a long meeting outran the function budget, the run died without a trace, and that minute's
  mailbox and queue steps died with it). Now: meetings run in their own 5-minute cron (`/api/meet-tick`), at most two per
  run, a trace written before every slow step, a doc set aside after three cut-short attempts; the minute loop keeps a
  budget (queue stops at 50 s, Pulp poll at 95 s); the health page returns 503 and the brief lists an Issue when any
  reader's heartbeat is stale (5 min; Meet 20 min); every Slack event is recorded with its outcome and `/api/slack-check`
  shows per workspace which channels the bot is in (nine workspaces had the app but no invites). Meetings: only the
  agency's actions become cards, the client's to-dos are listed; the sorter knows the team by name; the headline is the
  call's name; a doc Gemini has not finished is left for later; action items run as queue jobs of five; a message never
  matches its own cards. Old test cards and the soak records were purged; the daily brief lists every item.
- **2026-09-15, Slack (Arun):** no test with an outside actor; the Slack path is built to the feed standard and proves
  itself on the first real client message. Reply reminders at 20 min, 1 hour, 1 day, then daily until a team reply or
  the Acknowledged button; never for thank-yous or messages the model reads as closing. Install is a browser step per
  workspace (`/api/slack/install`), invites from the Slack app; the workspace links itself to the client by name, or
  from the first "which client?" answer. `files:read` added for voice clips (Abela to be reinstalled once).

- **2026-09-11, Google Chat surfaces:** the DM with the Task Hub app is the front door (forward, type, voice, `/task`; no
  mention). The Intake space is retired (a space app only gets mentioned messages; the Workspace Events API could
  change that later, about an hour plus admin scopes, not for go-live). The review space stays, renamed by Arun
  (hub knows it by ID `AAQAjieDBM4`). Source label for DM messages: "Task Hub, <name>". Feed wording: "the feed". Feed space renamed "Task Hub Feed".
  App install: manual, one click per person (Chat → + → Apps → Task Hub → Install). Chat app visibility box (Cloud
  Console → Chat API → Configuration) holds the Google Group `all.team@mangoeyesagency.com`; do not edit it again:
  each change re-evaluates the app for every account and on 2026-09-14 it detached the app from Arun's phone
  (share sheet showed only the service-account contact, "Direct message couldn't be created"). Reinstalling the app
  fixed it. The `task-hub@…` contact in Chat is the service account (from Drive sharing), never the app. Marketplace admin push
  considered 2026-09-11 and not done (three console prompts exist in the session if ever wanted). Guide step 1.
  **Correction 2026-09-14:** the share-sheet failure was not the visibility box. Google's "Send to" sheet lists spaces
  and directory people; an app's DM appears only while it is fresh in the phone's cache (proved: open the DM, send
  "test", and the app is back in the list). So the phone path is the space **Task Hub Drop** (register row 1.13),
  read by the hub itself every minute as Arun; the DM stays for typing on a computer. Space avatars are emoji only:
  Drop 📥, Feed 📋, both on the orange background.

- **Shape.** One Next.js app on Vercel (project `mangoeyes-task-hub`, domain `pm-tasks.vercel.app`, branch
  `claude/mangowise-task-automation-3qnd3k`), Neon Postgres via the Vercel integration (variable `storage_DATABASE_URL`,
  code accepts any `*_DATABASE_URL`). Model: Claude Sonnet 5 (`LLM_MODEL`), two structured calls per message; the card match (2026-11-12) uses `claude-haiku-5-5` (`LLM_MODEL_MATCH`).
- **Slack = client side only.** One Slack app ("Task Hub"), distributed, installed per client workspace via
  `/api/slack/install`. One workspace = one client. Staff recognised by email domain `mangoeyesagency.com`
  (`STAFF_EMAIL_DOMAINS`, exceptions in `STAFF_EMAILS`). Bot reads channels it is invited to. Only ever writes an
  emoji reaction in a client workspace. Home workspace (MangoEyes) installed: `T05941HP5A4`.
- **Google Chat = team side.** Spaces: **PM Review** `AAQAjieDBM4` (drafts, questions, P1 alerts, acks, nudges,
  daily summary) and **Intake** `AAQAUYuXnAc` (paste WhatsApp/any message with `@Task Hub`, drop voice notes,
  `/task` form with client dropdown, notes, priority, source). Chat app configured in add-on mode; endpoint
  `/api/gchat` handles both classic and add-on event formats; token audience = project number or endpoint URL.
  Google Cloud project `mangoeyes-task-hub`, number `354018118635`, service account
  `task-hub@mangoeyes-task-hub.iam.gserviceaccount.com` (Sheets, Chat, Speech-to-Text, Drive, Gmail enabled).
- **Direct messages with Task Hub = intake without a mention.** Google only delivers space messages that mention
  the app, so the Intake space needs `@Task Hub`; a 1:1 chat with Task Hub delivers everything (forwarded WhatsApp
  text and voice notes from the phone's share sheet). Always on in the current Chat API config (no toggle exists).
- **Voice notes.** Google Speech-to-Text (same service account). ≤ ~1 min: synchronous, seconds. Longer (up to
  hours; Arun needs 20 min): uploaded to bucket `<project>-task-hub-voice` (auto-created in ASIA-SOUTH1 if the
  service account may; else `VOICE_BUCKET`), long-running recognition, polled by queue job `transcribe_poll` every
  minute, then processed like typed text; one 🎙️ line on receipt, task lines when done. Audio kept in the bucket.
  English with UK/IN/US accents; Hinglish would need a language switch. ~2 cents per audio minute.
- **Client name after (or before) a forward.** A forwarded message with no client name gets "Which client is this
  for?" in its own thread (Intake) or chat (DM) plus the needs-a-person card in PM Review. A reply that is just a
  client name in that thread, or the next message in the DM within 30 min, sets the client and processes it; the PM
  Review card is replaced by one line. A name sent *before* the forward is kept 15 min (`client_hint:<sender>`) and
  applied to the next message without a client. Answering from PM Review (dropdown or thread reply) still works.
- **Email intake** (built 2026-09-09). The intake address is an alias of arun@mangoeyesagency.com, so
  `GMAIL_MAILBOX=arun@mangoeyesagency.com` and `GMAIL_INTAKE_ADDRESS=taskhub@mangoeyesagency.com,intake@mangoeyesagency.com`
  (renamed 2026-09-14 on Arun's decision; comma-separated list, drop intake@ once the team has switched). Domain-wide delegation added for service-account unique id 117215744015492300607 with gmail.readonly +
  gmail.modify. Service account project role: Storage Admin only (for the voice bucket).
  Service account impersonates it via domain-wide delegation (scopes gmail.readonly + gmail.modify). Every minute:
  mails to the intake address without the Gmail label "Task Hub" (newer than 3 days) are parsed (forwards read from
  the inside: original sender + body; quoted history dropped), noise-filtered (`emailNoise`), client resolved from
  subject/note prefix → original sender's domain → text, run through the pipeline as channel `email`, then labelled.
  `/api/gmail-check` proves the connection; `gmail_poll_last` on /api/health shows the last run.
- **Meeting notes** (built 2026-09-10). Until 2026-09-30 each organiser shared their Drive folder with the service
  account; now the hub reads Drive as each team member (domain-wide delegation, `drive.readonly`) and queries every
  "… Notes by Gemini" doc at any depth, shortcuts resolved (Google's newer layout is "Google Meet/<meeting> - <date>/"). Every 5 minutes (minute % 5 == 2) new docs from the last 3 days are read (max 3 per tick). One model call
  (`sortMeeting`) sorts items into action / idea / decision / discussion and names the client per item (MangoEyes for
  internal). Actions go per client through the normal pipeline as channel `meet` (dedupe against open tasks, Staging
  card, feed line; no client → needs-a-person card); ideas 💡 and decisions 📌 are stored in `meeting_items` and get
  one line each (max 6); discussion stays in `meetings.notes`. Feed: one 📝 header per meeting + a ↳ tally line.
  MCP tools: meetings, meeting_detail, ideas, decisions. `/api/meet-check` shows folders/docs visible; `?run=1` reads now.
  Tables `meetings`, `meeting_items` (schema applied by `/api/setup`).
- **Acknowledgements.** Every team-side intake (Intake space, /task, forwarded email, voice note) gets one line in
  PM Review with the outcome. Client-channel messages produce drafts, not ack lines. Client-facing replies: never.
- **Unanswered client nudge.** Client posts in Slack and no MangoEyes reply → one line in PM Review at 5 min and at
  60 min (`reply_nudge_minutes: [5, 60]`), one per channel per mark, any team reply clears. No model call.
- **Review = Staging in Pulp, not buttons in Chat** (decided 2026-09-08). Every task becomes a real card in the board's
  `Staging` list; the PM drags it out and assigns it, and that is the approval (sheet row written then, stamp says
  "drag in Pulp"). PM Review is a short feed, one line per task, all asks from one message in a single post
  (headline `🆕 *HOH* · new task · Dev · Slack, Dr Mehta` since 2026-09-18, the card line with title and link in the thread; P1 lines start with 🔴). Messages that belong to an
  existing task are commented onto that card and get one 🔁 line, nothing new created. Only these still need a
  person in Chat: "needs a person" cards (unknown client, voice note too long) and the unanswered-client nudges.
  Those cards are answered either with the dropdown/buttons or by a typed reply in the card's thread that mentions
  @Task Hub (client name, "not a task", "make it a task", "approve", "merge"); card threads are remembered in
  settings `gchat_thread:<thread>`.
  `REVIEW_MODE=approve` brings back Approve/Not-a-task cards; that mode is used automatically while Pulp is not
  connected (no Staging list to approve from). No automatic move from Staging to To Do yet: who to assign is
  undecided; revisit later.
- **PM Overview sheet** (`1NXjvbfpJB36pb0BkkG08JEcUa35AxQ3PV5Nsj95I9-8`, shared with the service account as Editor).
  Tasks are written into **each client's own tab** under its existing headers
  (S. NO. | TASK | PULP/CARD LINK | DATE ADDED | DUE DATE | PRIORITY | ASSIGNED TO | STATUS | DEPARTMENT | COMMENTS):
  next serial, `DD-MMM-YYYY` dates, department labels (Development/Content/Graphics/SEO/PM), Status "To Do",
  "Task assigned." in Comments, inserted **above the DONE divider**. After creation the hub only updates Status and
  Date Completed, locating the row by Pulp link (PMs may rearrange rows freely); a Done task is moved below the
  DONE divider automatically. Priority/Assigned To/Comments are write-once. Comments carries the audit stamp on creation:
  `Task assigned. Added by Task Hub · approved by <PM name> · 08-Sep-2026 14:32 IST · from Slack, <sender>` (template
  `initial_note` and `stamp_timezone` in config/sheet.yaml; "drag in Pulp" when approved by dragging; retries keep the
  original approver). No extra column. The **Config** tab is the client directory only
  (id, name, scope, slack_team_id, aliases, email_domains, whatsapp_numbers, board overrides, client_facing_ack,
  sheet_tab), mirrored into the DB every minute.
- **Pulp.** API v1 at `https://pulp.mangoeyes.io/api/v1`, Bearer `PULP_TOKEN` (`pulp_sk_…`, acts as one Pulp user who
  must be a member of every board; created in Pulp → Settings → API Keys). `src/lib/pulp.ts` is written against the
  real brief: `{data}` envelope, UUID ids, `POST /boards/{id}/cards {list_id,name}` then `PATCH /cards/{id}`
  (description, due_date), labels and members attached by name, `POST /cards/{id}/move {list_id}`,
  `POST /cards/{id}/comments {content}`. No updated-since endpoint and `GET /boards/{id}/cards` is capped at 1000
  (the Development board has more), so the minute poll fetches each hub card by id (`GET /cards/{id}`, open or
  completed in the last 7 days, max 150 per tick) and diffs `list_id`; the sheet Status is reconciled against
  `settings sheet_stage:<task>` every minute, so a failed write is retried. `pulp_poll_last` in settings (shown on
  /api/health) carries the last run's per-task reasoning and errors. Boards in config/boards.yaml may be a
  UUID, the 8-char URL prefix, or the board name (Graphics is by name); lists (`Staging`, `To Do`, `Needs scope`)
  are created by the hub if missing. Card links are `<base>/board/<board>?card=<card>` (`card_url` in boards.yaml);
  the Pulp board page opens that card's pop-up on load (confirmed 2026-09-09). Department sprint boards (renamed weekly, ids stable),
  all clients on each, client name as a label: SEO `d4424c02-a0ee-4bec-93be-afb4d6547a88`, Content (Writers)
  `54d3e767-8899-4875-b88f-faf45b0d82af`, Development `0fac54b7-3a47-4645-9d67-87f7d24ed32a` (also PM/general,
  internal, Needs scope), Graphics `088afc03-75da-4c0f-a7f6-a37a9208c515`, Automation (Onboarding & Automations)
  `ec7258b2-556c-4fcd-be34-21ed81b078e0`, Video `8f4eb438-d311-4e6a-8288-9b73bd64271b`. Other boards are never touched.
  List names match ignoring case/punctuation ("To-Do" = "To Do"); only lists named Done/Completed/Closed count as
  finished ("Ready to Use / Go Live" does not). Boards' own To Do lists are spelled "To-Do"/"To-do" on Dev, Writers,
  Graphics, Automation; "To Do" on SEO, Video.
  `/api/pulp-check` proves the connection (add `?create=1` to create missing lists). 2026-09-09: first key was bound to
  Arun's personal profile (arunchandel9@gmail.com, no board memberships) because Pulp's key dropdown listed both of
  his profiles by name only; Pulp fixed (dropdown shows workspace members with email, /me + /boards share the web
  app's visibility). New key for arun@mangoeyesagency.com in `PULP_TOKEN`; `/api/pulp-check` all `ok` on 2026-09-09
  (Staging lists created on all six boards). Mistake that day: the first `?create=1` run also created a duplicate
  "To Do" list on Development, Writers, Graphics and Onboarding & Automations because matching was exact; Arun to
  archive those four extra lists in the UI (API cannot). Matching fixed since.
- **Nothing fails quietly** (built 2026-09-10). Every message is stored before processing; card and sheet writes retry
  from the queue (`create_card` creates the missing Staging card without approving; `sync_sheet` re-runs the approval
  keeping the approver). Watchdog every 10 min (minute % 10 == 5): messages older than 3 min with no outcome and no
  request are reprocessed up to 3 times, then marked `failed` + one ⚠️ line in PM Review with the link; hub tasks with
  no Pulp card are created on retry, ⚠️ after 3 failures; queue jobs report ⚠️ at 5 attempts and are abandoned at 8.
  Daily summary has a "⚠️ Needs attention" section for all three. Heartbeat `tick_last`: /api/health returns
  `tickAgeSeconds` and HTTP 503 with `ok:false` when the tick is older than 5 min, for an uptime monitor.
  Team rule for the guide: the feed is the receipt; no line within 2 minutes means it is not in the system, use /task.
- **Data retention.** Keep everything forever. `RAW_RETENTION_DAYS` exists but is off (0).
- **Sheet → hub mirror** (built 2026-09-09). Every client tab of the PM Overview sheet is read into `tasks` with
  `origin='sheet'` (key `card:<pulp id>` or `row:<tab>:<serial>:<title>`): title, status text, department label,
  priority, assignee, dates (DD-MMM-YYYY and common variants), Comments; rows below the DONE divider count as done.
  Runs at `/api/sheet-sync` on demand and every 10 minutes from the tick. Never writes to the sheet or Pulp. Hub-made
  rows are matched by Pulp link and only pick up a PM-typed Assigned To. The Pulp poll only follows hub-origin tasks.
  So the MCP hub and the summary answer from the PMs' own record, history included. First full import 2026-09-09:
  15 tabs, 1164 rows, no errors (per-tab keys; upsert on conflict). Tab names may carry stray spaces ("Dr Sabrina ",
  " Dr Tanov Eyes & Aesthetics"); matching trims them.
- **MCP hub** (built 2026-09-09). `https://pm-tasks.vercel.app/api/mcp/<key>` (Streamable HTTP via `mcp-handler`
  2.x / `@modelcontextprotocol/server` 2.0). Per-person keys `mh_…` minted with `/api/setup?mcp_key=<name>|<email>`,
  sha256 stored in settings `mcp_key:<hash>`, revoked with `?mcp_revoke=`. Tools: list_clients, search_tasks,
  task_detail, client_summary, recent_messages, daily_summary, add_request (→ card created at once with the details given in Claude), people, hub_status.
  Read side lives in `src/lib/hub.ts`; the EOD route uses the same `dailySummaryText` (`/api/eod?dry=1` previews).
  How-to for PMs: `docs/MCP.md`.
- **Cost.** Only two model calls per message; ~$6/month at 500 messages on Sonnet 5. Hub questions run on each PM's
  own assistant over MCP (phase 3), never on the API bill.
- **Not Hermes.** Intake is event-driven and must not decide; Hermes runs code only when its agent decides and needs
  an always-on server. Hermes may later sit beside the hub as a chat client. Full text in `PLAN.md` Appendix A.

## Verified working

- Vercel deploy, database tables (`/api/setup`), health page, cron secret `CRON_SECRET` (value known to Arun).
- Service account reads the sheet: `/api/sheet-check` maps every active client tab completely.
- Slack app created from manifest, distribution on, installed in MangoEyes (home).
- Google Chat app configured and added to both spaces (welcome message will appear after the add-on-format fix).
- Pulp: key acts as arun@mangoeyesagency.com, six department boards reachable, Staging lists present.
- **Milestone A reached 2026-09-09:** Intake message → two requests → two Staging cards (Dev, Writers) → one two-line
  post in PM Review with card links. Google's caller for the add-on style app is
  `service-<project>@gcp-sa-gsuiteaddons.iam.gserviceaccount.com` (accepted since; before that every event got 401 and Chat
  showed "Task Hub not responding").
- **Milestone C reached 2026-09-09:** Arun's Claude connected to `/api/mcp/<key>` and answered "what is pending for
  HOH" with the Staging task, links and counts. Sheet history imported afterwards so answers cover pre-hub tasks.
- **Milestone B reached 2026-09-09:** dragging the Dev card out of Staging wrote the row into the "HOH - House Of Health"
  tab within a minute (poll → approveRequest moveCard:false → insertTaskRow with stamp "approved by drag in Pulp").
  Card → Done then set Status "Done" and moved the row below the DONE divider (after the by-id poll fix).
- **Scope gate built 2026-09-10:** gated request types (`new_page`, `new_feature` in `config/routing.yaml`) create their
  card in the **Needs scope** list on the Development board (`departments.scope` in `config/boards.yaml`; a client row
  can override) instead of Staging. Request status `needs_scope`; feed line links "Needs scope card"; hub/MCP status
  "Needs scope"; daily summary section "Waiting for a person: Staging / Needs scope" marks them. Dragging the card out
  of Needs scope is the approval, same as Staging (sheet row, stamp). The retry job also honours the gate. Live test:
  send "we want a new landing page for Botox" in Intake, expect the card under Needs scope on Development.
- Unit tests: 73 passing (`npm test`). Build clean.

## Open items

The current list lives in `docs/NOW.md` (rewritten at the end of every session): what is being watched, what waits on
Arun, what awaits his go. Go-live day's items (2026-09-15) were: the first client Slack message, the next Meet call, a
voice note over 10 minutes, the first brief (all seen since); remove the old `intake@` alias once the team uses
`taskhub@`; rename the Pulp list "Dependancy" to "Dependency".

Older items, all done: Config tab (15 clients), Chat live tests, Pulp key and Staging lists, duplicate To Do lists
archived, mailbox named, Slack installed per client workspace by Arun, new-page chain dropped, uptime monitor set,
board override kept but unused (decision: department boards only), test cards, rows and records purged before go-live.

## Phases (agreed 2026-09-09; six phases, timings set by Arun)

| Phase | Covers | Status |
|---|---|---|
| 1. Foundation | App, DB, config, Config tab, Google Cloud, Slack app | Done |
| 2. Intake | Slack, Chat + DMs, /task form, voice notes (short + long), email, noise filter, extract/classify, client detection | Done; email and long voice notes await their first live test |
| 3. Cards and sheet | Pulp Staging cards, drag approval, sheet rows + stamp, Done sync, nudges, daily summary | Done |
| 4. Hub | MCP with per-person keys, sheet history mirrored every 10 min | Done (milestone C) |
| 5. Meetings and routing | Meet notes from the Drive folder, scope gate | Done. New-page chain dropped 2026-09-10 (pages are mostly one person's work now; PM adds extra cards by hand) |
| 6. Soak and handover | 2 hours on live traffic with filter tuning; 1 hour team brief + one-page guide. Plan: `docs/SOAK.md` | Done 2026-09-15 except what only real traffic can prove (first Slack client message, next Meet call, tonight's brief). Handover pages written; team brief ready to post |

After go-live, one hour each when wanted: weekly per-client digest, approval-loop nudges, auto-move Staging → To Do.

## Environment variables in Vercel (names only)

Required: `storage_DATABASE_URL` (Neon; any `*_DATABASE_URL` or `POSTGRES_URL` is accepted), `ANTHROPIC_API_KEY`,
`CRON_SECRET`, `GOOGLE_SERVICE_ACCOUNT_B64`, `GOOGLE_PROJECT_NUMBER`, `PM_SHEET_ID`, `GCHAT_REVIEW_SPACE` (the feed),
`PULP_TOKEN`, `GMAIL_MAILBOX` (arun@), `GMAIL_INTAKE_ADDRESS` (comma-separated intake aliases), `SLACK_CLIENT_ID`,
`SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`.
Optional, with defaults: `LLM_MODEL` (claude-sonnet-5), `LLM_MODEL_MATCH` (claude-haiku-5-5, the card match only), `MATCH_DAILY_CAP` (40 model calls a day for the card match; 0 = free checks only), `REVIEW_SURFACE` (gchat), `REVIEW_MODE` (notify),
`GCHAT_INBOX_NAME` ("Task Hub Drop"), `CHAT_READER` (defaults to `GMAIL_MAILBOX`; the account the Drop space is read as),
`GCHAT_ENDPOINT_URL`, `GCHAT_INTAKE_SPACE` (retired space), `PM_SHEET_CONFIG_TAB` (Config), `PULP_BASE_URL`,
`STAFF_EMAIL_DOMAINS` (mangoeyesagency.com), `STAFF_EMAILS`, `VOICE_BUCKET`, `VOICE_BUCKET_LOCATION`, `SPEECH_V2` (off = v1 engine only), `SPEECH_V2_TRIES`,
`SLACK_BOT_TOKEN` (fallback only), `SLACK_REVIEW_CHANNEL`, `SLACK_INTAKE_CHANNEL`, `SLACK_P1_CHANNEL`,
`RAW_RETENTION_DAYS` (0 = keep everything), `INTAKE_PAUSED` (the kill switch),
`QUIET_START_UTC` / `QUIET_END_UTC` (default `17:00` / `05:30`; outside Monday to Friday 11:00 to 22:30 IST the minute crons run every 15 minutes),
`DEV_BOT_FORWARD` (the Grok dev-bot hand-off, 1.14; `false` until the `gmail.send` scope is granted and the Config addresses are filled), `DEV_BOT_TEAM_CC` (the team Cc'd on every hand-off; defaults to the first `email_intake_groups` entry, `clientsuccess.team@`), `GMAIL_SEND_FROM` (the From of the hub's own mail; defaults to the first `GMAIL_INTAKE_ADDRESS`, taskhub@).

## Useful commands (replace the secret with the real CRON_SECRET)

```
curl -H "Authorization: Bearer <CRON_SECRET>" "https://pm-tasks.vercel.app/api/setup"          # apply schema, seed
curl -H "Authorization: Bearer <CRON_SECRET>" "https://pm-tasks.vercel.app/api/sheet-check"    # tabs + header mapping
curl -H "Authorization: Bearer <CRON_SECRET>" "https://pm-tasks.vercel.app/api/pulp-check?create=1"  # Pulp key, boards, lists
https://pm-tasks.vercel.app/api/health                                                          # what is configured
```
