import { google, type gmail_v1 } from "googleapis";
import { resolveClientFromText, stripClientPrefix, clientFromRecipients, oneClient } from "./resolve";
import { clientFromKnownEmail, knownClientPeople } from "./slack";
import { emailNoise, splitQuotedHistory } from "./filter/noise";
import { noise as noiseConfig } from "./config";
import { allClients, enqueue, sql } from "./db";
import { idleOn, noteBeat } from "./idle";
import { processMessage } from "./pipeline";
import { postAck, humanOutcome } from "./review";
import { transcribeAudio, isAudio, sniffAudio, startLongTranscription, hintPhrases } from "./transcribe";
import { fuzzyClientFromText } from "./resolve";
import type { Message, Client } from "./types";

/**
 * Email intake: one mailbox (intake@mangoeyesagency.com), read every minute through the service account with
 * domain-wide delegation. Clients' emails and ad-platform alerts are forwarded there; forwarded WhatsApp emails too.
 * Each unseen mail is turned into a Message on channel "email" and run through the same pipeline as Slack and Chat.
 * Processed mails get the Gmail label "Task Hub" so the same mail is never read twice, and the DB dedupes by id anyway.
 */

const LABEL = "Task Hub";
export const gmailConfigured = () => !!process.env.GOOGLE_SERVICE_ACCOUNT_B64 && !!process.env.GMAIL_MAILBOX;
/** The Google Workspace user the hub reads as. An alias is not a user: set the real mailbox that owns the alias. */
export const mailbox = () => (process.env.GMAIL_MAILBOX ?? "").trim().toLowerCase();
/** The address mails are sent to (the alias), used to filter the inbox. Defaults to the mailbox. */
/**
 * The intake addresses: GMAIL_INTAKE_ADDRESS, comma-separated ("taskhub@…,intake@…" while the team switches), plus the
 * group addresses in config/noise.yaml the hub is a member of (clientsuccess.team@, 2026-09-30): a mail to or copying
 * any of them is mail to the hub.
 */
export const intakeAddresses = () => [...(process.env.GMAIL_INTAKE_ADDRESS ?? process.env.GMAIL_MAILBOX ?? "").split(","), ...(noiseConfig().email_intake_groups ?? [])].map((a) => a.trim().toLowerCase()).filter(Boolean);
/** The main intake address (the first one), for display. */
export const intakeAddress = () => intakeAddresses()[0] ?? "";
/**
 * Gmail search clause: any intake address in To or Cc, or the mail delivered to it (a group's copy carries the group in
 * the headers and the hub only in Delivered-To). Spelt out so it never depends on what Gmail counts under "to:".
 */
export const toIntakeQuery = () => { const a = intakeAddresses(); return a.length ? `{${a.map((x) => `to:${x} cc:${x} deliveredto:${x}`).join(" ")}} ` : ""; };

let _gmail: gmail_v1.Gmail | null = null;
export function gmail(): gmail_v1.Gmail {
  if (_gmail) return _gmail;
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_B64;
  if (!b64 || !mailbox()) throw new Error("GMAIL_NOT_CONFIGURED");
  const creds = JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as { client_email: string; private_key: string };
  const auth = new google.auth.JWT({
    email: creds.client_email, key: creds.private_key, subject: mailbox(),
    scopes: ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.modify"],
  });
  _gmail = google.gmail({ version: "v1", auth });
  return _gmail;
}

/**
 * A separate Gmail client with the gmail.send scope, for the dev-bot hand-off (1.14). The scope must be granted on the
 * service account's domain-wide delegation in Google Admin; until it is, send throws 403 and the dispatcher records the
 * failure (nothing is lost). Kept apart from gmail() so a read never carries send rights it does not need.
 */
let _gmailSend: gmail_v1.Gmail | null = null;
export function gmailSend(): gmail_v1.Gmail {
  if (_gmailSend) return _gmailSend;
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_B64;
  if (!b64 || !mailbox()) throw new Error("GMAIL_NOT_CONFIGURED");
  const creds = JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as { client_email: string; private_key: string };
  const auth = new google.auth.JWT({
    email: creds.client_email, key: creds.private_key, subject: mailbox(),
    scopes: ["https://www.googleapis.com/auth/gmail.send"],
  });
  _gmailSend = google.gmail({ version: "v1", auth });
  return _gmailSend;
}

/** The From address of the hub's own outgoing mail: an alias of the mailbox (taskhub@), falling back to the first intake address. */
export const sendFrom = () => (process.env.GMAIL_SEND_FROM || intakeAddress() || mailbox()).trim();

/** A mail is from a Grok dev bot when its local part is "develop" or "develop+<tag>" (the hub never reads those as asks). */
export const isDevBotAddress = (email: string) => /^develop(\+[^@]*)?@/i.test(email.trim());

/** Base64url without padding, as Gmail's raw field wants. */
const toBase64Url = (s: Buffer | string) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** An encoded-word for a header value with non-ASCII characters (RFC 2047). ASCII passes through unchanged. */
const encHeader = (v: string) => (/[^\x00-\x7F]/.test(v) ? `=?UTF-8?B?${Buffer.from(v, "utf8").toString("base64")}?=` : v);

export interface SentMail { id: string; threadId: string }

/**
 * Send one plain-text mail as the hub (the dev-bot hand-off, 1.14). The body is sent UTF-8 base64 so the client's own
 * words survive intact. A custom header marks it as the hub's own, so the copy that lands back in the mailbox (the team
 * group is on Cc, and the group is an intake address) is skipped by the reader, never read as a fresh ask.
 */
export async function sendMail(o: { to: string; cc?: string | null; subject: string; body: string }): Promise<SentMail> {
  const bodyB64 = Buffer.from(o.body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  const headers = [
    `From: MangoEyes Task Hub <${sendFrom()}>`,
    `To: ${o.to}`,
    o.cc ? `Cc: ${o.cc}` : "",
    `Subject: ${encHeader(o.subject)}`,
    `X-TaskHub-DevBot: 1`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
  ].filter(Boolean).join("\r\n");
  const raw = toBase64Url(`${headers}\r\n\r\n${bodyB64}`);
  const res = await gmailSend().users.messages.send({ userId: "me", requestBody: { raw } });
  return { id: res.data.id ?? "", threadId: res.data.threadId ?? "" };
}

/** True when a Gmail thread is one the hub started with a dev bot: its replies (bot's and team's) are not asks. */
export async function isDevBotThread(threadId: string | null | undefined): Promise<boolean> {
  if (!threadId) return false;
  const r = await sql()`select 1 from dev_bot_sends where gmail_thread_id = ${threadId} limit 1`;
  return r.length > 0;
}

// ---- parsing ----

const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function header(msg: gmail_v1.Schema$Message, name: string): string {
  return msg.payload?.headers?.find((h) => (h.name ?? "").toLowerCase() === name.toLowerCase())?.value ?? "";
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Prefer text/plain; fall back to text/html stripped. Walks nested multiparts. */
export function bodyText(payload: gmail_v1.Schema$MessagePart | undefined): string {
  if (!payload) return "";
  let plain = "", html = "";
  const walk = (p: gmail_v1.Schema$MessagePart) => {
    const mime = (p.mimeType ?? "").toLowerCase();
    if (p.body?.data) {
      if (mime === "text/plain" && !plain) plain = b64url(p.body.data);
      else if (mime === "text/html" && !html) html = b64url(p.body.data);
    }
    for (const c of p.parts ?? []) walk(c);
  };
  walk(payload);
  return (plain || htmlToText(html)).replace(/\r\n/g, "\n");
}

export interface ParsedMail {
  id: string; threadId: string; subject: string; from: string; fromEmail: string; to: string; cc: string; date: Date;
  isForward: boolean; originalFrom: string | null; originalFromEmail: string | null; note: string; body: string;
  /** The earlier thread the sender replied to, quote marks removed, capped: context for the model, never the ask. */
  history: string; headers: Record<string, string>;
}

const emailOf = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

/** Drop signatures ("Kind regards," and everything after), image placeholders, and mobile footers. */
export function stripSignature(text: string): string {
  // "[image: logo]" placeholders come from Gmail's text rendering; keep the alt text so "[image: Kind regards," still reads as a signature start.
  const lines = text.replace(/\[image:\s*([^\]\n]*)\]?/gi, "$1").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const l = line.trim();
    if (/^--\s*$/.test(l)) break;
    if (/^((kind|best|warm|many)\s+)?(regards|thanks|thank you|cheers|sincerely|best)\s*[,!.]?\s*$/i.test(l)) break;
    if (/^(sent from |get outlook for|sent via )/i.test(l)) break;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * A forwarded mail is read from the inside out: the forwarder's note above the marker, then the original sender
 * and body below it. Anything quoted deeper than that (earlier replies) is dropped.
 */
export function parseMail(raw: gmail_v1.Schema$Message): ParsedMail {
  const subject = header(raw, "Subject");
  const from = header(raw, "From");
  const text = bodyText(raw.payload);
  const headers: Record<string, string> = {};
  for (const h of raw.payload?.headers ?? []) if (h.name && h.value) headers[h.name] = h.value;
  const marker = text.search(/^-{2,}\s*(Forwarded message|Original message)\s*-{2,}\s*$/im);
  const isForward = /^\s*(fwd?|fw)\s*:/i.test(subject) || marker >= 0;
  let note = "", body = text, originalFrom: string | null = null;
  if (marker >= 0) {
    note = text.slice(0, marker).trim();
    const block = text.slice(marker).split("\n").slice(1); // drop the marker line
    // Header lines of the forwarded block: From / Date / Subject / To / Cc, then a blank line, then the body.
    // Long To:/Cc: lines wrap onto continuation lines, so the block runs to the first blank line once a header was seen.
    let i = 0, seen = false;
    for (; i < block.length; i++) {
      const l = block[i].trim();
      if (!l) { if (seen) { i++; break; } continue; }
      const m = l.match(/^(From|Date|Subject|To|Cc|Sent)\s*:\s*(.*)$/i);
      if (!m && !seen) break;
      if (m) { seen = true; if (m[1].toLowerCase() === "from") originalFrom = m[2].trim(); }
    }
    body = block.slice(i).join("\n");
  }
  const split = splitQuotedHistory(body);
  body = stripSignature(split.latest);
  note = stripSignature(splitQuotedHistory(note).latest);
  return {
    id: raw.id ?? "", threadId: raw.threadId ?? "", subject, from, fromEmail: emailOf(from), to: header(raw, "To"), cc: header(raw, "Cc"),
    date: raw.internalDate ? new Date(Number(raw.internalDate)) : new Date(),
    isForward, originalFrom, originalFromEmail: originalFrom ? emailOf(originalFrom) : null, note, body, history: split.history, headers,
  };
}

// ---- reading the mailbox ----

async function labelId(): Promise<string> {
  const g = gmail();
  const list = await g.users.labels.list({ userId: "me" });
  const hit = list.data.labels?.find((l) => (l.name ?? "").toLowerCase() === LABEL.toLowerCase());
  if (hit?.id) return hit.id;
  const created = await g.users.labels.create({ userId: "me", requestBody: { name: LABEL, labelListVisibility: "labelShow", messageListVisibility: "show" } });
  return created.data.id!;
}

/**
 * Mails to the intake address the hub has not seen, newest 20, oldest first. The database is the guard (ids already
 * stored are skipped); the Gmail label is a convenience for people. Sent mail is NOT excluded: the intake address is
 * an alias of this mailbox, so a mail the owner sends or forwards to it is ONE Gmail message carrying both the Sent
 * and Inbox labels (Gmail keeps a single copy per Message-ID). Excluding Sent would drop every self-sent mail.
 */
export async function fetchNewMails(): Promise<gmail_v1.Schema$Message[]> {
  const g = gmail();
  // -in:drafts: the phone's share sheet writes a draft (To, subject, no attachment yet) a few seconds before it sends;
  // a poll in that window would read the draft as a mail of its own.
  const q = `${toIntakeQuery()}-label:"${LABEL}" newer_than:3d -in:spam -in:trash -in:drafts`;
  const list = await g.users.messages.list({ userId: "me", q, maxResults: 20 });
  const ids = (list.data.messages ?? []).map((m) => m.id!).reverse();
  if (!ids.length) return [];
  const seen = new Set((await sql()`select external_id from messages where channel = 'email' and external_id = any(${ids}::text[])`).map((r) => String(r.external_id)));
  const out: gmail_v1.Schema$Message[] = [];
  for (const id of ids) {
    if (seen.has(id)) { markProcessed(id).catch(() => { /* label is best effort */ }); continue; }
    const full = (await g.users.messages.get({ userId: "me", id, format: "full" })).data;
    if ((full.labelIds ?? []).includes("DRAFT")) continue; // belt and braces: search results can lag the label
    out.push(full);
  }
  return out;
}

let _labelId: string | null = null;
export async function markProcessed(id: string): Promise<void> {
  const g = gmail();
  const attempt = async () => { _labelId = _labelId ?? (await labelId()); await g.users.messages.modify({ userId: "me", id, requestBody: { addLabelIds: [_labelId] } }); };
  try { await attempt(); }
  catch { _labelId = null; await attempt(); } // the cached label may have been deleted by a person; look it up again once
}

const staffDomains = () => (process.env.STAFF_EMAIL_DOMAINS ?? "mangoeyesagency.com").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
const isStaffEmail = (e: string) => staffDomains().some((d) => e.endsWith("@" + d));

/** Pure: the addresses a mail went to that are neither the team's nor the hub's own. */
export function outsideRecipients(lines: string): string[] {
  const own = intakeAddresses();
  const all = Array.from(lines.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g), (m) => m[0].toLowerCase().replace(/[.>,;]+$/, ""));
  return [...new Set(all)].filter((a) => !isStaffEmail(a) && !own.includes(a));
}

/**
 * The client of a mail that names none itself, from what the hub already filed (2026-11-13):
 * its thread (every mail of the conversation already filed belongs to one client), or, for someone outside the team,
 * their own earlier mails (two or more, all filed under one client). A client's person writing from another
 * company's address is asked about once, not on every mail.
 */
export async function clientFromMailHistory(o: { threadId: string | null; senderEmail: string; senderIsStaff: boolean }, clients: Client[]): Promise<{ client: Client; how: string } | null> {
  if (o.threadId) {
    const t = await sql()`select distinct client_id from messages where channel = 'email' and thread_ref = ${o.threadId} and client_id is not null and scope = 'client'`;
    if (t.length) return oneClient(t.map((r) => String(r.client_id)), clients, "mail_thread");
  }
  if (o.senderIsStaff || !o.senderEmail.includes("@")) return null;
  const s = await sql()`select client_id, count(*)::int as n from messages where channel = 'email' and not sender_is_staff and client_id is not null and scope = 'client'
    and position(${"<" + o.senderEmail + ">"} in lower(sender)) > 0 and created_at > now() - interval '180 days' group by client_id`;
  return s.length === 1 && Number(s[0].n) >= 2 ? oneClient([String(s[0].client_id)], clients, "past_sender") : null;
}

/** Outside addresses whose own mails are filed under one client (two or more, never two clients): address → client id. */
export async function knownMailSenders(): Promise<Map<string, string>> {
  const rows = await sql()`select lower(substring(sender from '<([^>]+)>')) as email, min(client_id) as client_id from messages
    where channel = 'email' and not sender_is_staff and client_id is not null and scope = 'client' and created_at > now() - interval '180 days'
    group by 1 having count(*) >= 2 and count(distinct client_id) = 1`;
  return new Map(rows.filter((r) => r.email).map((r) => [String(r.email), String(r.client_id)]));
}

/** The one client the people a team mail was sent to belong to: Config domain, known from Slack, or known from their own mails. */
async function clientOfRecipients(addresses: string[], clients: Client[]): Promise<{ client: Client; how: string } | null> {
  if (!addresses.length) return null;
  return clientFromRecipients(addresses, await knownClientPeople(), clients, await knownMailSenders());
}

const FOUND_BY: Record<string, string> = { recipients: "who the mail was sent to", mail_thread: "the earlier mails of the same conversation", past_sender: "the sender's earlier mails" };

/**
 * A second look at the mails of the last two weeks still waiting on "which client?" (queue job `mail_recipients`):
 * once after the deploy that taught the hub to read recipients, threads and earlier mails, and again whenever someone
 * picks the client of a mail, so the rest of that conversation follows the pick. Where a client is now clear, the
 * question card becomes one line and the mail is read as that client's. The result is kept in settings
 * `mail_client_rerun_last` and shown by hub_status.
 */
export async function rerunWaitingMails(): Promise<{ looked: number; found: number }> {
  const rows = await sql()`select id, sender, sender_is_staff, thread_ref, raw->'gmail'->>'to' as to_line, raw->'gmail'->>'cc' as cc_line from messages
    where channel = 'email' and skip_reason = 'unknown_client' and client_id is null and created_at > now() - interval '14 days' order by created_at limit 60`;
  let found = 0;
  if (rows.length) {
    const clients = await allClients();
    const people = await knownClientPeople();
    let senders = await knownMailSenders();
    const { closeNeedsHumanCard } = await import("./review");
    // Oldest first: a mail filed by its thread counts for the same sender's later mails.
    for (const r of rows) {
      const staff = !!r.sender_is_staff;
      const hit = (staff ? clientFromRecipients(outsideRecipients(`${String(r.to_line ?? "")}, ${String(r.cc_line ?? "")}`), people, clients, senders) : null)
        ?? await clientFromMailHistory({ threadId: (r.thread_ref as string | null) ?? null, senderEmail: emailOf(String(r.sender)), senderIsStaff: staff }, clients);
      if (!hit) continue;
      const done = await sql()`update messages set client_id = ${hit.client.id}, scope = ${hit.client.scope}, skip_reason = null where id = ${r.id} and skip_reason = 'unknown_client' returning id`;
      if (!done.length) continue;
      await closeNeedsHumanCard(String(r.id), `👤 Client found from ${FOUND_BY[hit.how] ?? "the mail"}: ${hit.client.name}. Nothing to pick; the result follows in this thread.`);
      await enqueue("process_message", { messageId: String(r.id) }, 0);
      found++;
      // A mail just filed can make its sender known for the mails after it.
      if (!staff) senders = await knownMailSenders();
    }
  }
  const result = { looked: rows.length, found };
  await sql()`insert into settings (key, value) values ('mail_client_rerun_last', ${JSON.stringify({ at: new Date().toISOString(), ...result })}::jsonb)
    on conflict (key) do update set value = excluded.value`;
  return result;
}

/** After someone picked the client of a mail: the other waiting mails of that conversation are looked at again. */
export async function afterMailClientPick(messageId: string): Promise<void> {
  const r = await sql()`select 1 from messages where id = ${messageId} and channel = 'email' limit 1`;
  if (r.length) await enqueue("mail_recipients", {}, 15);
}

/** Attachments that are audio by type or name (WhatsApp voice notes shared to Gmail arrive as PTT-…, often octet-stream). */
export function audioParts(payload: gmail_v1.Schema$MessagePart | undefined): Array<{ attachmentId: string; filename: string; mimeType: string }> {
  const out: Array<{ attachmentId: string; filename: string; mimeType: string }> = [];
  const walk = (p: gmail_v1.Schema$MessagePart) => {
    const id = p.body?.attachmentId, name = p.filename ?? "", mime = (p.mimeType ?? "").toLowerCase();
    if (id && name && !/^image\//.test(mime) && (isAudio(mime, name) || mime === "application/octet-stream")) out.push({ attachmentId: id, filename: name, mimeType: mime });
    for (const c of p.parts ?? []) walk(c);
  };
  if (payload) walk(payload);
  return out;
}

/** Turn one mail into a hub Message and run it. Returns a short outcome for the poll report. */
export async function ingestMail(raw: gmail_v1.Schema$Message): Promise<string> {
  const mail = parseMail(raw);
  // Dev-bot hand-off loop guard (1.14): the hub's own hand-off mail (the team group on Cc is an intake address, so a
  // copy lands back here), the bot's reply, and the team's replies on that thread are never read as new asks.
  if (mail.headers["X-TaskHub-DevBot"] ?? mail.headers["X-Taskhub-Devbot"]) return `${mail.subject.slice(0, 40)} → hub's own dev-bot mail, ignored`;
  if (isDevBotAddress(mail.fromEmail) || (mail.originalFromEmail && isDevBotAddress(mail.originalFromEmail))) return `${mail.subject.slice(0, 40)} → dev bot reply, ignored`;
  if (await isDevBotThread(mail.threadId)) return `${mail.subject.slice(0, 40)} → on a dev-bot thread, ignored`;
  const rfcId = mail.headers["Message-ID"] ?? mail.headers["Message-Id"] ?? null;
  if (rfcId) {
    const dup = await sql()`select 1 from messages where channel = 'email' and raw->'gmail'->>'messageId' = ${rfcId} limit 1`;
    if (dup.length) return `${mail.subject.slice(0, 40)} → already received (same Message-ID)`;
  }
  const clients = await allClients();
  // Who really wrote it: the original sender of a forward, else the From.
  const senderEmail = mail.originalFromEmail ?? mail.fromEmail;
  const senderName = (mail.originalFrom ?? mail.from).replace(/<[^>]+>/, "").replace(/"/g, "").trim() || senderEmail;
  const senderIsStaff = isStaffEmail(senderEmail);
  const subjectClean = mail.subject.replace(/^\s*((fwd?|fw|re)\s*:\s*)+/i, "").trim();

  // Voice notes shared to the mailbox from a phone: transcribe them and treat the words as the body.
  let voice = false, transcriptNote = "", longJob: import("./transcribe").LongJob | null = null;
  const transcripts: string[] = [];
  for (const a of audioParts(raw.payload)) {
    try {
      const att = await gmail().users.messages.attachments.get({ userId: "me", messageId: mail.id, id: a.attachmentId });
      const buf = Buffer.from(String(att.data.data ?? ""), "base64");
      if (!isAudio(a.mimeType, a.filename) && !sniffAudio(buf)) continue;
      const hints = hintPhrases(clients.flatMap((c) => [c.name, ...(c.aliases ?? [])]));
      const t = await transcribeAudio(buf, a.mimeType, a.filename, hints);
      if ("text" in t && t.text) { transcripts.push(t.text); voice = true; }
      else if ("tooLong" in t) { longJob = await startLongTranscription(buf, a.mimeType, a.filename, undefined, hints); voice = true; }
      else transcriptNote = ` (voice note could not be transcribed: ${"error" in t ? t.error : "unknown"})`;
    } catch (e) { transcriptNote = ` (voice note failed: ${(e as Error).message.slice(0, 120)})`; }
  }
  const composed = [
    subjectClean ? `Subject: ${subjectClean}` : "", mail.note, mail.body, ...transcripts,
    mail.history ? `${HISTORY_MARKER}\n${mail.history}` : "",
  ].filter(Boolean).join("\n\n").trim();

  const verdict = emailNoise({ from: senderEmail, fromIsStaff: senderIsStaff, isForward: mail.isForward, headers: mail.headers, text: composed }, noiseConfig());

  // Client: the subject/note ("HOH: ...", "[PSS]"), the sender's domain from the Config row, the sender as a person the
  // hub knows from a client's Slack workspace (or their private domain, 2026-09-30), then the note text.
  const hit = resolveClientFromText(`${subjectClean}\n${mail.note}`, clients)
    ?? resolveClientFromText(senderEmail, clients)
    ?? (senderIsStaff ? null : await clientFromKnownEmail(senderEmail, clients))
    // A team member writing to a client names the client by who the mail goes to (2026-11-13).
    ?? (senderIsStaff ? await clientOfRecipients(outsideRecipients(`${mail.to}, ${mail.cc}`), clients) : null)
    // The conversation it belongs to, or the sender's own earlier mails, when those are already filed under one client.
    ?? await clientFromMailHistory({ threadId: mail.threadId, senderEmail, senderIsStaff }, clients)
    ?? resolveClientFromText(composed.slice(0, 400), clients);
  // A misheard name in a voice note is a suggestion on the "which client?" card, never a decision.
  const fuzzy = !hit && voice ? fuzzyClientFromText(composed.slice(0, 600), clients) : null;
  const m: Message = {
    channel: "email", externalId: mail.id, teamId: null, clientId: hit?.client.id ?? null, scope: hit ? hit.client.scope : "unknown",
    sender: `${senderName} <${senderEmail}>`, senderIsStaff, sentAt: mail.date,
    text: hit ? stripClientPrefix(composed, hit.client) : composed,
    permalink: `https://mail.google.com/mail/u/0/#all/${mail.id}`, threadRef: mail.threadId,
    raw: {
      gmail: { id: mail.id, messageId: rfcId, threadId: mail.threadId, subject: mail.subject, from: mail.from, to: mail.to, cc: mail.cc, isForward: mail.isForward, originalFrom: mail.originalFrom },
      ...(voice ? { voice: true } : {}),
      ...(fuzzy ? { suggestedClient: { id: fuzzy.client.id, name: fuzzy.client.name, heard: fuzzy.matched } } : {}),
    },
  };
  if (longJob) {
    // Long voice note: store now, let the minute tick finish it (queue job transcribe_poll → process_message).
    const stored = await sql()`insert into messages (channel, external_id, client_id, scope, sender, sender_is_staff, sent_at, text, text_hash, permalink, thread_ref, raw, skip_reason)
      values ('email', ${m.externalId}, ${m.clientId}, ${m.scope}, ${m.sender}, ${m.senderIsStaff}, ${m.sentAt.toISOString()}, ${m.text}, ${m.externalId}, ${m.permalink}, ${m.threadRef}, ${JSON.stringify(m.raw)}::jsonb, 'transcribing')
      on conflict (channel, external_id) do nothing returning id`;
    if (stored.length) await enqueue("transcribe_poll", { messageId: stored[0].id, job: longJob, typed: m.text }, 60);
    return `${subjectClean.slice(0, 40)} → long voice note, transcribing`;
  }
  const result = await processMessage(m, verdict);
  const n = result.requestIds?.length ?? 0;
  // A "which client?" / "attachment only" card is already the feed post for this mail: no extra line. A mail with no
  // ask is recorded and nothing is posted (2026-09-30: the team's threads copy the hub's group; conversation must not
  // reach the feed, only what needs a person).
  const askedOnCard = (result.outcome === "review" && n === 0 && /^(unknown_client|attachment_only)$/.test(result.reason ?? "")) || result.reason === "client_unhappy";
  const quiet = result.outcome === "skipped" && (verdict.skip || result.reason === "no_ask");
  if (!(result.outcome === "review" && n) && !quiet && !askedOnCard) {
    await postAck({ message: { ...m, text: subjectClean || m.text }, outcome: result.outcome, detail: `${humanOutcome(result.outcome, result.reason)}${transcriptNote}`, messageId: result.messageId || null });
  }
  return `${subjectClean.slice(0, 40)} → ${result.outcome}${result.reason ? ` (${result.reason})` : ""}`;
}

/** Separates the sender's words from the earlier thread in the stored text; the pipeline and the model treat what follows as context only. */
export const HISTORY_MARKER = "Earlier in this thread (context only, not the ask):";

/**
 * Self-heal: mails a retired rule dropped in its last three days are re-run once. Until 2026-09-30 a team member's
 * mail that only copied the hub was skipped as "staff outgoing"; until 2026-10-06 every copy that came through the
 * hub's group was skipped as "bulk_precedence" (Google Groups' list headers read as a newsletter's). process_message
 * updates the row in place, so a re-run never repeats: the reason changes or a request appears.
 */
export const RETIRED_SKIP_REASONS = ["staff_outgoing", "bulk_precedence"];
async function requeueDroppedIntakeMails(): Promise<number> {
  const hits = await sql()`select id from messages where channel = 'email' and skip_reason = any(${RETIRED_SKIP_REASONS}::text[]) and created_at > now() - interval '3 days' limit 50`;
  for (const r of hits) {
    await sql()`update messages set skip_reason = 'requeued' where id = ${r.id}`;
    await enqueue("process_message", { messageId: String(r.id) }, 0);
  }
  return hits.length;
}

/**
 * One poll: read new mails, process each, label it. Errors are per mail so one bad mail never blocks the rest.
 * `requeue` is the once-a-day self-heal. An empty mailbox does not open Postgres: Gmail's own label is the cursor.
 */
export async function pollMailbox(opts: { requeue?: boolean } = {}): Promise<{ read: number; outcomes: string[]; errors: string[] }> {
  const outcomes: string[] = [], errors: string[] = [];
  let mails: gmail_v1.Schema$Message[] = [];
  if (opts.requeue) {
    try { const n = await requeueDroppedIntakeMails(); if (n) outcomes.push(`${n} mail(s) to ${intakeAddress()} re-run (dropped earlier as staff outgoing or as a group copy read as bulk)`); } catch (e) { errors.push(`requeue: ${(e as Error).message.slice(0, 120)}`); }
  }
  try { mails = await fetchNewMails(); } catch (e) {
    const failed = { read: 0, outcomes, errors: [(e as Error).message.slice(0, 200)] };
    await noteBeat("gmail", failed);
    if (!(await idleOn())) {
      try { await sql()`insert into settings (key, value) values ('gmail_poll_last', ${JSON.stringify({ at: new Date().toISOString(), ...failed })}::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`; } catch { /* ignore */ }
    }
    return failed;
  }
  for (const raw of mails) {
    try {
      outcomes.push(await ingestMail(raw));
    } catch (e) { errors.push(`${header(raw, "Subject").slice(0, 40)}: ${(e as Error).message.slice(0, 160)}`); }
    try { await markProcessed(raw.id!); } catch (e) { errors.push(`label ${raw.id}: ${(e as Error).message.slice(0, 120)}`); }
  }
  const report = { read: mails.length, outcomes, errors };
  const quiet = report.read === 0 && outcomes.length === 0 && errors.length === 0;
  if (!quiet || !(await idleOn())) {
    try {
      await sql()`insert into settings (key, value) values ('gmail_poll_last', ${JSON.stringify({ at: new Date().toISOString(), ...report })}::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`;
    } catch { /* ignore */ }
  }
  await noteBeat("gmail", { ...report, errors });
  return report;
}
