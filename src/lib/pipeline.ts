import { sql, allClients, channelPaused, enqueue } from "./db";
import { pokeExpire, pokeWatchdog } from "./idle";
import { noise } from "./config";
import { pulp } from "./pulp";
import { dedupe, textHash } from "./dedupe";
import { extract } from "./llm/extract";
import { classify } from "./llm/classify";
import { route } from "./route";
import type { Message, Client } from "./types";
import { postThreadFollowupComment } from "./slack";
import { postReview, postText, postFeed, wordsLine, reviewMode, followupLine, feedHeadline, followupHeadline, messageThreadKey, suggestedClientOf, feedThreadKeyOf, inSharedThread, sourceLabel, senderUserOf, DEPT, threadUrl, type WaitingOn } from "./review";
import { postProposal } from "./proposal";
import { dispatchDevBot } from "./devbot";
import { reminderFromMessage, senderName } from "./reminders";
import { whenLabel, workingDaysFrom } from "./when";
import type { AskKindT } from "./llm/extract";
import type { Draft, RouteDecision, Priority } from "./types";

export interface ProcessResult {
  messageId: string;
  outcome: "skipped" | "attached" | "review" | "paused";
  reason?: string;
  requestIds?: string[];
}

/**
 * Store → filter → dedupe → extract → classify → route → review.
 * Every branch is recorded. Nothing is silently dropped.
 */
export const PROBLEM = /\b(not working|isn'?t working|doesn'?t work|broken|down|error|bug|issue|missing|stopped|failing|fails|crash|wrong|please fix|fix)\b/i;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** The sender's own words: the stored text without the "Earlier in this thread" context a mail may carry. */
export function latestPart(text: string): string {
  const i = text.indexOf("Earlier in this thread (context only, not the ask):");
  return (i >= 0 ? text.slice(0, i) : text).trim();
}

/** The Pulp link of a task's card, for feed lines that point at an existing card. */
async function cardLink(taskId: string | null | undefined): Promise<string | null> {
  if (!taskId) return null;
  const t = await sql()`select board_id, pulp_card_id from tasks where id = ${taskId}`;
  return t.length && t[0].pulp_card_id ? pulp.cardUrl(String(t[0].board_id ?? ""), String(t[0].pulp_card_id)) : null;
}

/** A matched task that is still only proposed: who has to tap Create card, and the thread where the card waits. */
async function waitingOn(requestId: string): Promise<WaitingOn | null> {
  const r = await sql()`select r.status, r.asked_user, r.proposal->>'thread' as thread, m.sender from requests r join messages m on m.id = r.message_id where r.id = ${requestId}`;
  if (!r.length || r[0].status !== "proposed") return null;
  const { mention } = await import("./reminders-util");
  const who = mention({ ownerUser: (r[0].asked_user as string | null) ?? null, ownerName: senderName({ sender: String(r[0].sender ?? "the PMs") } as Message) });
  return { who, threadUrl: threadUrl(r[0].thread as string | null) };
}

type Direct = { assignee?: string | null; department?: string | null; priority?: Priority | null; dueAt?: string | null };
const directOf = (m: Message): Direct | null => (m.raw as { direct?: Direct } | null)?.direct ?? null;

/**
 * Filed through Claude for an ask that is already waiting for a tap in the feed (2026-11-13): the card is made for
 * that ask, with the details given in Claude, and the proposal card in its thread becomes the outcome line. One ask,
 * one card, and the client's own words stay on it. Until then the hub answered "no card yet, tap Create card" and
 * made nothing, or made a second ask and left the first one waiting. Returns the new task's id, or null when the ask
 * is not waiting (it already has a card, or was decided).
 */
async function createWaitingAsk(targetRequestId: string, m: Message, direct: Direct): Promise<string | null> {
  const t = await sql()`select r.status, r.proposal->>'cardName' as card, coalesce(pm.raw->>'feedThreadKey', 'msg-' || pm.id::text) as thread_key
    from requests r join messages pm on pm.id = r.message_id where r.id = ${targetRequestId} and not exists (select 1 from tasks x where x.request_id = r.id)`;
  // Waiting for a tap, or closed unanswered after five working days: either way nobody decided, and this is the decision.
  if (!t.length || (t[0].status !== "proposed" && t[0].status !== "expired")) return null;
  const { decideProposal } = await import("./proposal");
  const line = await decideProposal("create", targetRequestId, m.sender, null, { department: direct.department ?? null, assignee: direct.assignee ?? null, priority: direct.priority ?? null, dueAt: direct.dueAt ? new Date(direct.dueAt) : null });
  try {
    const gchat = await import("./gchat");
    if (t[0].card && gchat.gchatConfigured()) await gchat.updateMessageText(String(t[0].card), line);
    else await postText(line, { threadKey: String(t[0].thread_key) });
  } catch (e) { console.error("proposal card update failed", (e as Error).message); }
  const made = await sql()`select id from tasks where request_id = ${targetRequestId} limit 1`;
  return made.length ? String(made[0].id) : null;
}

/** Store a message with a reason and nothing else (an acknowledgement, an image, a note still transcribing). */
export async function storeSkipped(m: Message, skipReason: string): Promise<{ id: string }> {
  const rows = await sql()`
    insert into messages (channel, external_id, client_id, scope, sender, sender_is_staff, sent_at, text, text_hash, permalink, thread_ref, raw, skip_reason)
    values (${m.channel}, ${m.externalId}, ${m.clientId}, ${m.scope}, ${m.sender}, ${m.senderIsStaff}, ${m.sentAt.toISOString()}, ${m.text}, ${textHash(m.text || m.externalId)}, ${m.permalink}, ${m.threadRef}, ${JSON.stringify(m.raw)}::jsonb, ${skipReason})
    on conflict (channel, external_id) do update set skip_reason = excluded.skip_reason returning id`;
  return { id: rows[0].id as string };
}

export async function processMessage(m: Message, noiseVerdict: { skip: boolean; reason: string | null }, opts: { rerun?: boolean } = {}): Promise<ProcessResult> {
  // Repeats are judged on the sender's own words, never on the earlier thread a mail carries as context.
  const hash = textHash(latestPart(m.text));

  // Store first, always. Idempotent on (channel, external_id). A re-run (client picked, "make it a task") updates the
  // stored row in place and clears its earlier requests, so the message is never without a row, even if the run dies.
  const stored = opts.rerun
    ? await sql()`
      insert into messages (channel, external_id, client_id, scope, sender, sender_is_staff, sent_at, text, text_hash, permalink, thread_ref, raw, skip_reason, sender_user)
      values (${m.channel}, ${m.externalId}, ${m.clientId}, ${m.scope}, ${m.sender}, ${m.senderIsStaff}, ${m.sentAt.toISOString()},
              ${m.text}, ${hash}, ${m.permalink}, ${m.threadRef}, ${JSON.stringify(m.raw)}::jsonb, ${noiseVerdict.skip ? noiseVerdict.reason : null}, ${senderUserOf(m)})
      on conflict (channel, external_id) do update set client_id = excluded.client_id, scope = excluded.scope, text = excluded.text, text_hash = excluded.text_hash, raw = excluded.raw, skip_reason = excluded.skip_reason, sender_user = excluded.sender_user
      returning id`
    : await sql()`
      insert into messages (channel, external_id, client_id, scope, sender, sender_is_staff, sent_at, text, text_hash, permalink, thread_ref, raw, skip_reason, sender_user)
      values (${m.channel}, ${m.externalId}, ${m.clientId}, ${m.scope}, ${m.sender}, ${m.senderIsStaff}, ${m.sentAt.toISOString()},
              ${m.text}, ${hash}, ${m.permalink}, ${m.threadRef}, ${JSON.stringify(m.raw)}::jsonb,
              ${noiseVerdict.skip ? noiseVerdict.reason : null}, ${senderUserOf(m)})
      on conflict (channel, external_id) do nothing
      returning id`;
  if (!stored.length) return { messageId: "", outcome: "skipped", reason: "already_seen" };
  const messageId = stored[0].id as string;
  if (!noiseVerdict.skip) await pokeWatchdog(new Date(Date.now() + 3 * 60_000));
  try { return await processStored(m, messageId, hash, noiseVerdict, opts); }
  catch (e) {
    // A run that dies (model call, Pulp, a bug) leaves its reason on the message: hub_status shows it under
    // stuckMessages, and the watchdog re-runs the message (2026-09-30: a Slack ask sat with no outcome and no trace of why).
    try { await sql()`update messages set raw = coalesce(raw, '{}'::jsonb) || ${JSON.stringify({ lastError: (e as Error).message.slice(0, 300), failedAt: new Date().toISOString() })}::jsonb where id = ${messageId}`; }
    catch { /* the original error is what matters */ }
    throw e;
  }
}

async function processStored(m: Message, messageId: string, hash: string, noiseVerdict: { skip: boolean; reason: string | null }, opts: { rerun?: boolean }): Promise<ProcessResult> {
  if (opts.rerun) await sql()`delete from requests where message_id = ${messageId} and id not in (select request_id from tasks where request_id is not null)`;

  // Unanswered-client-message nudge: any client-authored Slack message starts a timer, request or not.
  if (m.channel === "slack" && !m.senderIsStaff && m.scope === "client" && !noiseVerdict.skip) {
    for (const mins of noise().reply_nudge_minutes) await enqueue("reply_check", { messageId, mins }, mins * 60);
  }

  if (noiseVerdict.skip) return { messageId, outcome: "skipped", reason: noiseVerdict.reason ?? "noise" };

  if (await channelPaused(m.channel)) {
    await enqueue("process_message", { messageId }, 300);
    return { messageId, outcome: "paused" };
  }

  const clients = await allClients();
  const client = clients.find((c) => c.id === m.clientId) ?? null;

  // A mail for a client the hub cannot tell is worth a "which client?" card only when it holds an ask: the team's threads
  // copy the hub's group, and a reply with no ask is recorded quietly (2026-09-30). One model call, before the card.
  if (m.channel === "email" && m.scope === "unknown" && noiseVerdict.reason !== "attachment_only") {
    const peek = await extract({ text: m.text, channel: m.channel, clientName: null, messageId, senderIsStaff: m.senderIsStaff });
    if (!peek.is_request || peek.asks.length === 0) {
      await sql()`update messages set skip_reason = 'no_ask' where id = ${messageId}`;
      return { messageId, outcome: "skipped", reason: "no_ask" };
    }
  }

  // Attachment only, or unknown client: a person decides, no model call.
  if (noiseVerdict.reason === "attachment_only" || m.scope === "unknown") {
    await sql()`update messages set skip_reason = ${noiseVerdict.reason ?? "unknown_client"} where id = ${messageId}`;
    // A DM sender is asked in their own thread (gchat route); the feed only carries finals. Other channels have no
    // thread to ask in, so the question goes to the feed as a card.
    const s = suggestedClientOf(m.raw);
    const why = noiseVerdict.reason ?? (s ? `unknown client, maybe ${s.name} (heard "${s.heard}")` : "unknown_client");
    if (m.channel !== "intake") await postReview({ kind: "needs_human", messageId, client, message: m, why });
    return { messageId, outcome: "review", reason: noiseVerdict.reason ?? "unknown_client" };
  }

  // A short reply inside a thread that already became a task belongs to that task: comment on its card, no model call.
  // Slack threads are keyed by the root message id; Chat DM threads by the thread name, following any merge to the card
  // the root itself was attached to.
  const shortReply = m.text.trim().split(/\s+/).length <= 12;
  if (m.threadRef && (noiseVerdict.reason === "thread_followup" || (m.channel === "intake" && shortReply))) {
    const root = m.channel === "intake"
      ? await sql()`
        select coalesce(r.merged_into, r.id) as request_id, t.id as task_id, pm.id as root_message_id,
               coalesce(mt.draft->>'title', r.draft->>'title') as title
        from messages pm join requests r on r.message_id = pm.id
        left join requests mt on mt.id = r.merged_into
        left join tasks t on t.request_id = coalesce(r.merged_into, r.id)
        where pm.channel = 'intake' and pm.thread_ref = ${m.threadRef} and pm.id <> ${messageId}
        order by pm.created_at asc, r.ask_index limit 1`
      : await sql()`
        select r.id as request_id, t.id as task_id, pm.id as root_message_id, r.draft->>'title' as title from messages pm
        join requests r on r.message_id = pm.id left join tasks t on t.request_id = r.id
        where pm.channel = ${m.channel} and pm.external_id = ${m.threadRef} order by r.ask_index limit 1`;
    if (root.length) {
      // Mark the message finished, or the 10-minute watchdog would re-run it (and re-post) every time.
      await sql()`update messages set skip_reason = 'attached' where id = ${messageId}`;
      const chasing = /\b(any update|update on|status|eta|any news|when will|still waiting|following up|follow up)\b|\?\s*$/i.test(m.text);
      await postThreadFollowupComment({ taskId: root[0].task_id, requestId: root[0].request_id, message: m, flag: chasing ? "client_waiting" : undefined });
      if (m.channel === "intake" && reviewMode() === "notify") {
        const line = followupLine({ client, existingTitle: String(root[0].title ?? "the task"), kind: "followup_change", pulpLink: await cardLink(root[0].task_id as string | null) });
        await postFeed({ headline: followupHeadline({ client, message: m, kind: "followup_change" }), detail: [line, wordsLine(m.text)].filter(Boolean).join("\n"), threadKey: messageThreadKey(String(root[0].root_message_id)) });
      }
      return { messageId, outcome: "attached", requestIds: [String(root[0].request_id)] };
    }
  }

  // Dedupe before any model call.
  const dd = await dedupe(m.clientId, latestPart(m.text), hash, messageId);
  if (dd.kind === "exact_duplicate" || dd.kind === "likely_duplicate") {
    await sql()`update messages set skip_reason = ${dd.kind} where id = ${messageId}`;
    // Filed through Claude and the same ask is still waiting for a tap: this is the tap.
    const viaClaude = directOf(m);
    if (viaClaude && !dd.taskId) { try { dd.taskId = await createWaitingAsk(dd.requestId, m, viaClaude); } catch (e) { console.error("card for the waiting ask failed", (e as Error).message); } }
    await postThreadFollowupComment({ taskId: dd.taskId, requestId: dd.requestId, message: m });
    if ((m.channel === "intake" || m.channel === "task_cmd" || m.channel === "slack" || inSharedThread(m)) && reviewMode() === "notify") {
      // The feed is the team's record: a repeat that was noted on its card gets a line too, not only the sender's thread.
      const t = await sql()`select coalesce(draft->>'title', '') as title from requests where id = ${dd.requestId}`;
      const line = followupLine({ client, existingTitle: String(t[0]?.title || "the task"), kind: "possible_duplicate", pulpLink: await cardLink(dd.taskId), waiting: await waitingOn(dd.requestId) });
      if (inSharedThread(m)) await postText(line, { threadKey: feedThreadKeyOf(m, messageId) });
      else await postFeed({ headline: followupHeadline({ client, message: m, kind: "possible_duplicate" }), detail: [line, wordsLine(m.text)].filter(Boolean).join("\n"), threadKey: messageThreadKey(messageId) });
    }
    return { messageId, outcome: "attached", reason: dd.kind, requestIds: [dd.requestId] };
  }

  // Daily cap per client: safety valve.
  if (m.clientId) {
    const cap = noise().per_client_daily_llm_cap;
    const n = await sql()`
      select count(*)::int as n from llm_calls l join messages mm on mm.id = l.message_id
      where mm.client_id = ${m.clientId} and l.created_at > now() - interval '1 day'`;
    if (Number(n[0].n) >= cap) {
      await postReview({ kind: "needs_human", messageId, client, message: m, why: "daily_cap" });
      return { messageId, outcome: "review", reason: "daily_cap" };
    }
  }

  // Model call 1.
  const voice = !!(m.raw as { voice?: boolean } | null)?.voice;
  const ex = await extract({ text: m.text, channel: m.channel, clientName: client?.name ?? null, messageId, voice, senderIsStaff: m.senderIsStaff, knownNames: voice ? clients.filter((c) => c.scope === "client").map((c) => c.name) : undefined });
  // A client message that closes the exchange ("perfect, that works now, thanks") needs no reply: the reply reminders stand down.
  if (m.channel === "slack" && !m.senderIsStaff && ex.needs_reply === false) {
    await sql()`update messages set raw = coalesce(raw, '{}'::jsonb) || '{"needsReply": false}'::jsonb where id = ${messageId}`;
  }
  // Guard: a problem statement is always an ask, whatever the model said ("… is not working" → fix it).
  const own = latestPart(m.text);
  if ((!ex.is_request || ex.asks.length === 0) && PROBLEM.test(own) && own.split(/\s+/).length >= 3) {
    ex.is_request = true;
    ex.asks = [{ kind: "task", ask: `Fix: ${own}`, quote: own, deadline: null, urgent: false, remind_at: null, owner: null, urls: [] }];
  }
  if (!ex.is_request || ex.asks.length === 0) {
    if (ex.tone === "unhappy" && !m.senderIsStaff) {
      // A displeased client with no ask is not "nothing": someone should reply. One ⚠️ line in the feed, listed in the brief until handled.
      await sql()`update messages set skip_reason = 'client_unhappy' where id = ${messageId}`;
      await postFeed({
        headline: feedHeadline({ icon: "⚠️", client, what: "client unhappy, reply needed", message: m }),
        detail: [wordsLine(m.text), ex.summary.length ? `Context: ${ex.summary.join(" ")}` : "", "No task made. A person should reply.", m.permalink ? `<${m.permalink}|Open the message>` : ""].filter(Boolean).join("\n"),
        threadKey: messageThreadKey(messageId),
      });
      return { messageId, outcome: "skipped", reason: "client_unhappy" };
    }
    await sql()`update messages set skip_reason = 'no_ask' where id = ${messageId}`;
    // Logged as a client update; surfaces in the EOD "updates, no task" bucket.
    return { messageId, outcome: "skipped", reason: "no_ask" };
  }

  const open = await openRequests(m.clientId);
  const requestIds: string[] = [];
  const feed: string[] = [];                         // thread lines: follow-ups noted on existing cards
  const proposals: Array<{ requestId: string; draft: Draft; route: RouteDecision; owner: string | null; quote: string }> = [];
  const other: string[] = [];                        // reminders, ideas, rules, notes: one line each, in the thread
  const kindsSeen = new Set<AskKindT>();
  let followKind: "possible_duplicate" | "followup_change" | null = null;
  const who = senderName(m);
  const src = sourceLabel(m).replace(" · ", ", ");

  for (let i = 0; i < ex.asks.length; i++) {
    const a = ex.asks[i];

    // Not a task: it has its own home and never a card (2026-09-22). Recorded as a request row so the record is complete.
    if (a.kind !== "task") {
      kindsSeen.add(a.kind);
      const status = { reminder: "reminder", idea: "idea", rule: "rule", note: "noted" }[a.kind];
      const ins = await sql()`
        insert into requests (message_id, client_id, scope, ask_index, summary, quote, request_type, department, priority, priority_reason, confidence, confidence_reason, draft, status, kind, decided_by, decided_at)
        values (${messageId}, ${m.clientId}, ${m.scope}, ${i}, ${a.ask}, ${a.quote}, ${a.kind}, 'general', 'P3', null, 1, 'sorted by kind',
                ${JSON.stringify({ title: a.ask, description: "", labels: [] })}::jsonb, ${status}, ${a.kind}, 'system:kind', now())
        returning id`;
      const requestId = String(ins[0].id);
      if (a.kind === "reminder") {
        const rem = await reminderFromMessage({ m, messageId, text: a.ask, remindAt: a.remind_at, requestId });
        other.push(`⏰ Reminder set for ${who} · ${a.remind_at ? whenLabel(rem.dueAt, true) : `tomorrow 10:00 (${whenLabel(rem.dueAt)})`} · ${a.ask} · it comes back to you in the feed then; reply here with another day to change it`);
      } else if (a.kind === "idea") {
        await sql()`insert into ideas (client_id, message_id, text, said_by, source, source_link, said_at, request_id) values (${m.clientId}, ${messageId}, ${a.ask}, ${who}, ${src}, ${m.permalink}, ${m.sentAt.toISOString()}, ${requestId})`;
        other.push(`💡 Idea, up for a decision on Monday: ${a.ask}`);
      } else if (a.kind === "rule") {
        if (m.clientId) await sql()`insert into client_rules (client_id, message_id, text, said_by, said_at) values (${m.clientId}, ${messageId}, ${a.ask}, ${who}, ${m.sentAt.toISOString()})`;
        other.push(`📌 Rule for ${client?.name ?? "this client"}, printed on their cards from now on: ${a.ask}`);
      } else {
        other.push(`ℹ️ Noted: ${a.ask}`);
      }
      continue;
    }

    // Model call 2.
    const cl = await classify({
      ask: a.ask, quote: a.quote, deadline: a.deadline, urls: a.urls,
      clientName: client?.name ?? null, scope: m.scope, channel: m.channel,
      openRequests: open.map((o, idx) => ({ index: idx, title: o.title, status: o.status })),
      messageId,
    });

    // The same task twice in one message (the extractor split one ask, the classifier gave both the same title): one
    // card, not two. 2026-09-28: "finalise a model for endolift training" was proposed twice and both were created.
    const sameTitle = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const twin = proposals.find((p) => sameTitle(p.draft.title) === sameTitle(cl.title));
    if (twin) {
      await sql()`insert into requests (message_id, client_id, scope, ask_index, summary, quote, request_type, department, priority, confidence, confidence_reason, draft, status, kind, merged_into, decided_by, decided_at)
        values (${messageId}, ${m.clientId}, ${m.scope}, ${i}, ${a.ask}, ${a.quote}, ${cl.request_type}, ${twin.route.department}, ${twin.route.priority}, ${cl.confidence}, 'same task as another ask in this message', ${JSON.stringify({ title: cl.title, description: cl.description, labels: [] })}::jsonb, 'merged', 'task', ${twin.requestId}, 'system:same_message', now())`;
      continue;
    }

    // Urgency is the sender's plain word, never the tone the model read into the message (2026-09-29: "we really need" gave P1).
    const r = route({
      requestType: cl.request_type, modelDepartment: cl.department,
      priorityHint: cl.priority_hint, priorityReason: cl.priority_reason,
      text: `${a.ask} ${a.quote}`, client, urgent: a.urgent, deadline: a.deadline,
    });

    const ins = await sql()`
      insert into requests (message_id, client_id, scope, ask_index, summary, quote, request_type, department, priority, priority_reason, confidence, confidence_reason, draft, status, kind)
      values (${messageId}, ${m.clientId}, ${m.scope}, ${i}, ${a.ask}, ${a.quote}, ${cl.request_type}, ${r.department},
              ${r.priority}, ${r.priorityReason}, ${cl.confidence}, ${cl.confidence_reason},
              ${JSON.stringify({ title: cl.title, description: cl.description, labels: r.labels })}::jsonb, 'proposed', 'task')
      returning id`;
    const requestId = ins[0].id as string;
    requestIds.push(requestId);

    // Belongs to an open request: noted on its card, nothing new proposed.
    if (cl.same_as_open !== null && open[cl.same_as_open]) {
      const target = open[cl.same_as_open];
      // Filed through Claude and that ask is still waiting for a tap: this is the tap (card made for the waiting ask).
      const viaClaude = directOf(m);
      if (viaClaude && !target.taskId && target.status === "proposed") {
        try { const made = await createWaitingAsk(target.id, m, viaClaude); if (made) { target.taskId = made; target.status = "created"; } }
        catch (e) { console.error("card for the waiting ask failed", (e as Error).message); }
      }
      if (cl.same_as_kind === "nudge") {
        await sql()`update requests set status = 'merged', merged_into = ${target.id} where id = ${requestId}`;
        await sql()`update tasks set waiting_on_client_since = null where request_id = ${target.id}`;
        await postThreadFollowupComment({ taskId: target.taskId, requestId: target.id, message: m, flag: "client_waiting" });
        continue;
      }
      const kind = cl.same_as_kind === "duplicate" && dd.kind === "possible_duplicate" ? "possible_duplicate" : "followup_change";
      await sql()`update requests set status = 'merged', merged_into = ${target.id}, decided_by = 'system:same_thread' where id = ${requestId}`;
      await postThreadFollowupComment({ taskId: target.taskId, requestId: target.id, message: m });
      feed.push(followupLine({ client, existingTitle: target.title, kind, pulpLink: await cardLink(target.taskId), waiting: await waitingOn(target.id) }));
      followKind ??= kind;
      continue;
    }

    // The classifier still reads it as an update or a question: a note, never a card.
    if (r.noCard) {
      await sql()`update requests set status = 'noted', kind = 'note', decided_by = 'system:no_card', decided_at = now() where id = ${requestId}`;
      requestIds.pop();
      kindsSeen.add("note");
      other.push(`ℹ️ Noted: ${cl.title}`);
      continue;
    }

    proposals.push({ requestId, draft: { title: cl.title, description: cl.description, labels: r.labels }, route: r, owner: a.owner, quote: a.quote });
    await pokeExpire(new Date(workingDaysFrom(new Date(), 5).getTime() + 60_000));
  }

  const threadKey = inSharedThread(m) ? feedThreadKeyOf(m, messageId) : messageThreadKey(messageId);
  const detail = [...feed, ...other, wordsLine(m.text)].filter(Boolean).join("\n");

  if (!proposals.length) {
    // Every item found its home; nothing to build. One feed line so the message is on record, never silent.
    const first = [...kindsSeen][0];
    const reason = feed.length ? undefined : kindsSeen.size === 1 && first !== "note" ? first : kindsSeen.size > 1 ? "noted" : "no_card";
    if (!feed.length) await sql()`update messages set skip_reason = ${reason === "noted" ? "no_card" : reason ?? "no_card"} where id = ${messageId}`;
    const head = feed.length
      ? followupHeadline({ client, message: m, kind: followKind ?? "followup_change" })
      : first === "reminder" && kindsSeen.size === 1 ? feedHeadline({ icon: "⏰", client, what: `reminder set for ${who}`, message: m })
      : first === "idea" && kindsSeen.size === 1 ? feedHeadline({ icon: "💡", client, what: "idea noted for Monday", message: m })
      : first === "rule" && kindsSeen.size === 1 ? feedHeadline({ icon: "📌", client, what: "rule noted", message: m })
      : feedHeadline({ icon: "ℹ️", client, what: "noted, no task", message: m });
    if (inSharedThread(m)) { if (detail) await postText(detail, { threadKey }); }
    else await postFeed({ headline: head, detail, threadKey });
    return feed.length ? { messageId, outcome: "review", requestIds } : { messageId, outcome: "skipped", reason, requestIds };
  }

  // Filed through Claude with the details already given (2026-09-23): the person confirmed in Claude, so the card is
  // made at once and the feed gets the line and the outcome, no card with buttons.
  const direct = directOf(m);
  if (direct) {
    const { decideProposal, storeProposal } = await import("./proposal");
    const p1 = proposals.filter((p) => (direct.priority ?? p.route.priority) === "P1").length;
    const what = proposals.length === 1 ? (p1 ? "P1 card created via Claude" : "card created via Claude") : `${proposals.length} cards created via Claude`;
    await postFeed({ headline: feedHeadline({ icon: p1 ? "🔴" : "🆕", client, what, message: m }), detail, threadKey });
    const outcomes: string[] = [];
    for (const p of proposals) {
      try {
        // The hub's defaults go on the request first, so anything Claude did not say (due, department, priority) is the hub's decision, as on the card.
        await storeProposal({ requestId: p.requestId, message: m, route: p.route, owner: direct.assignee ?? p.owner });
        const line = await decideProposal("create", p.requestId, m.sender, null, { department: direct.department ?? null, assignee: direct.assignee ?? null, priority: direct.priority ?? null, dueAt: direct.dueAt ? new Date(direct.dueAt) : null });
        outcomes.push(line);
      } catch (e) { outcomes.push(`⚠️ Card not created for "${p.draft.title}": ${(e as Error).message.slice(0, 160)}. It stays proposed; reply "create" here to try again.`); await enqueue("post_proposal", { requestId: p.requestId }, 60); }
    }
    await postText(outcomes.join("\n"), { threadKey });
    // A card just made through Claude may answer an ask still waiting in the feed under other words (match.ts).
    try { const { queueHubCardMatch } = await import("./match"); await queueHubCardMatch(m.clientId, proposals.map((p) => p.requestId)); }
    catch (e) { console.error("match: queue failed", (e as Error).message); }
    return { messageId, outcome: "review", requestIds };
  }

  // Tasks: one feed line for the message; the words, the other items and one proposal card per task in its thread.
  const p1 = proposals.filter((p) => p.route.priority === "P1").length;
  const depts = [...new Set(proposals.map((p) => DEPT[p.route.department] ?? p.route.department))];
  const what = proposals.length === 1 ? (p1 ? "P1 task to confirm" : "task to confirm") : `${proposals.length} tasks to confirm${p1 ? `, ${p1 === 1 ? "one" : p1} P1` : ""}`;
  if (!inSharedThread(m)) await postFeed({ headline: feedHeadline({ icon: p1 ? "🔴" : "🆕", client, what, extra: depts.length === 1 ? depts[0] : null, message: m }), detail, threadKey });
  else if (detail) await postText(detail, { threadKey });
  for (const p of proposals) {
    try { await postProposal({ requestId: p.requestId, client, message: m, messageId, draft: p.draft, route: p.route, owner: p.owner, quote: p.quote }); }
    catch (e) {
      console.error("proposal card failed, queued:", (e as Error).message);
      await enqueue("post_proposal", { requestId: p.requestId }, 60);
    }
  }
  // The team may have made the card already (right after the call, before the notes were read): one look, queued only
  // when this client has a hand-made card from the last few days (match.ts).
  try { const { queueAskMatch } = await import("./match"); await queueAskMatch(m.clientId, proposals.map((p) => p.requestId)); }
  catch (e) { console.error("match: queue failed", (e as Error).message); }
  // Dev-bot hand-off (1.14): a website/landing-page task for a client with a Grok bot is emailed to that bot in real
  // time, the client-success team on Cc, so it previews on the email thread as today. Inert unless DEV_BOT_FORWARD is on
  // and the client has a bot wired; never throws into the pipeline.
  await dispatchDevBot({ client, message: m, text: latestPart(m.text), messageId, proposals, threadKey });
  return { messageId, outcome: "review", requestIds };
}

async function openRequests(clientId: string | null): Promise<Array<{ id: string; taskId: string | null; title: string; status: string }>> {
  if (!clientId) return [];
  const rows = await sql()`
    select r.id, t.id as task_id, r.draft->>'title' as title, r.status
    from requests r left join tasks t on t.request_id = r.id
    where r.client_id = ${clientId} and r.created_at > now() - interval '14 days'
      and r.status in ('proposed','pending_review','approved','created','needs_scope')
      and (t.id is null or t.completed_at is null)
    order by r.created_at desc limit 20`;
  return rows.map((x) => ({ id: x.id as string, taskId: (x.task_id as string | null), title: x.title as string, status: x.status as string }));
}

export type { Client };
