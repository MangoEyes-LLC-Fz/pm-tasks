import { sql } from "./db";
import { noise } from "./config";
import { sendMail, isDevBotAddress } from "./gmail";
import { postText } from "./review";
import type { Client, Message } from "./types";

/**
 * The Grok dev-bot hand-off (docs/FEATURES.md 1.14).
 *
 * Each client's website and landing pages are built by that client's own Grok bot, reached at a develop+<tag>@ address.
 * Today the team copies a client's Slack/email requirement into an email thread with the right bot by hand; the bot
 * drafts a preview, gets approval on that thread, and does the work. This module does that copy automatically and in
 * real time: when the hub recognises a dev task for a client that has a bot wired, it emails the bot the client's own
 * words and the source link, with the client-success team on Cc, so the bot previews on that thread exactly as before.
 *
 * It is additive — the team can still send by hand, and the task still flows through the hub (proposal, card, sheet)
 * as usual. The send does not wait on the feed: the bot's own preview/approval on the email thread is the gate.
 *
 * Rollout is gated by DEV_BOT_FORWARD (off until the gmail.send scope is granted and the Config addresses are filled)
 * and by whether the client has an address at all, so the code is inert until it is deliberately turned on.
 */

export type Surface = "web" | "lp";

/** The master switch. Off until Arun grants the send scope and fills the Config addresses. */
export const devBotForwardEnabled = () => (process.env.DEV_BOT_FORWARD || "false").toLowerCase() === "true";

/** The address the client-success team is reached at: env override, else the hub's first intake group, else the known group. */
export const teamCc = () =>
  (process.env.DEV_BOT_TEAM_CC || noise().email_intake_groups?.[0] || "clientsuccess.team@mangoeyesagency.com").trim();

const LP = /\b(landing[\s-]?pages?|lp|lps|funnel pages?|campaign pages?|ad pages?)\b/i;
const WEB = /\b(website|web ?site|the site|our site|main site|home ?pages?|web ?pages?|the pages? on (?:the|our) site)\b/i;

/** Which surface the words name, or null when they name neither (or both). Explicit words always win over the default. */
export function detectSurface(text: string): Surface | null {
  const lp = LP.test(text), web = WEB.test(text);
  if (lp && !web) return "lp";
  if (web && !lp) return "web";
  return null;
}

/** A dev task is bot work when it routes to the dev department, or the words plainly name a website or a landing page. */
export function isDevBotWork(text: string, departments: string[]): boolean {
  return departments.includes("dev") || detectSurface(text) !== null;
}

export type Resolution =
  | { to: string; surface: Surface; how: "explicit" | "default" | "only_bot" }
  | { skip: "no_bot_for_surface"; surface: Surface };

/**
 * The bot a dev task goes to. Explicit words win; otherwise the client's default surface (blank = website). When the
 * chosen surface has no bot but the surface was only a default guess and the client has exactly one bot, it goes to
 * that one (a client with a single bot, e.g. landing pages only). An *explicit* surface with no bot is never rerouted
 * to the other surface's bot — it is left for the team to send by hand.
 */
export function resolveDevBot(client: Client, text: string): Resolution {
  const web = (client.devBotWeb || "").trim() || null;
  const lp = (client.devBotLp || "").trim() || null;
  const explicit = detectSurface(text);
  const surface: Surface = explicit ?? (client.devBotDefault === "lp" ? "lp" : "web");
  const want = surface === "lp" ? lp : web;
  if (want) return { to: want, surface, how: explicit ? "explicit" : "default" };
  if (!explicit) {
    if (web && !lp) return { to: web, surface: "web", how: "only_bot" };
    if (lp && !web) return { to: lp, surface: "lp", how: "only_bot" };
  }
  return { skip: "no_bot_for_surface", surface };
}

const surfaceWord = (s: Surface) => (s === "lp" ? "landing page" : "website");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const istStamp = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(d) + " IST";

export interface DispatchArgs {
  client: Client | null;
  message: Message;
  /** The sender's own words (the stored text without any quoted-thread context a mail carries). */
  text: string;
  messageId: string;
  proposals: Array<{ draft: { title: string }; route: { department: string } }>;
  threadKey: string;
}

/**
 * Send a dev task to its client's Grok bot, once per message. Posts one record line in the message's feed thread.
 * Silent (returns without sending) when the switch is off, the channel is not a client intake channel, the client has
 * no bot wired, or nothing in the message is bot work. Never throws into the pipeline: a send that fails is reported in
 * the thread and logged, and the task still stands on its own in the hub.
 */
export async function dispatchDevBot(a: DispatchArgs): Promise<void> {
  try {
    if (!devBotForwardEnabled()) return;
    const { client, message: m, text, proposals, threadKey } = a;
    if (!client || client.scope !== "client") return;
    // Where a client requirement originates. Not Claude (a PM making a card by hand) and not meeting notes.
    if (!["slack", "email", "intake"].includes(m.channel)) return;
    if (!proposals.length) return;
    // Belt and braces: never forward a message that itself came from a bot address.
    if (isDevBotAddress((m.sender.match(/<([^>]+)>/)?.[1] ?? m.sender).toLowerCase())) return;
    if (!client.devBotWeb && !client.devBotLp) return; // no bot wired for this client
    if (!isDevBotWork(text, proposals.map((p) => p.route.department))) return;

    const res = resolveDevBot(client, text);
    if ("skip" in res) {
      // Explicit website/landing-page task but that surface has no bot: tell the team to send it by hand.
      await postText(
        `📨 ${client.name} ${surfaceWord(res.surface)} has no dev bot wired — please send this one to the bot by hand.`,
        { threadKey },
      );
      return;
    }

    const titles = proposals.map((p) => p.draft.title).filter(Boolean);
    const subject = `[Task Hub] ${client.name} — ${res.surface === "lp" ? "Landing page" : "Website"} request: ${clip(titles[0] || "new request", 80)}`;
    const body = [
      `A new ${surfaceWord(res.surface)} request came in for ${client.name}.`,
      "",
      `From: ${m.sender}${m.senderIsStaff ? " (MangoEyes)" : ""}`,
      `Where: ${sourceName(m.channel)}`,
      `When: ${istStamp(m.sentAt)}`,
      m.permalink ? `Source: ${m.permalink}` : "",
      "",
      "Requirement — the client's own words:",
      "----------------------------------------",
      text.trim(),
      "----------------------------------------",
      "",
      "Picked up automatically by the MangoEyes Task Hub and sent to you to draft the preview and get approval on this thread, as usual. The client-success team is on Cc.",
    ].filter((l) => l !== undefined).join("\n");

    const cc = teamCc();
    let sent;
    try {
      sent = await sendMail({ to: res.to, cc, subject, body });
    } catch (e) {
      const msg = (e as Error).message || "";
      const scope = /insufficient|scope|403|permission|PERMISSION_DENIED/i.test(msg);
      await postText(
        scope
          ? `⚠️ Could not send to the ${client.name} ${surfaceWord(res.surface)} dev bot: the hub still needs permission to send mail (gmail.send). Please send this one by hand for now.`
          : `⚠️ Could not send to the ${client.name} ${surfaceWord(res.surface)} dev bot (${clip(msg, 120)}). Please send this one by hand.`,
        { threadKey },
      );
      console.error("devbot send failed", msg);
      return;
    }

    await sql()`
      insert into dev_bot_sends (client_id, message_id, surface, to_addr, cc_addr, gmail_message_id, gmail_thread_id, titles)
      values (${client.id}, ${a.messageId}, ${res.surface}, ${res.to}, ${cc}, ${sent.id || null}, ${sent.threadId || null}, ${titles.join(" · ") || null})`;

    const how = res.how === "default" ? " (surface not stated — sent to the default)" : res.how === "only_bot" ? " (the client's only dev bot)" : "";
    await postText(
      `📨 Sent to the ${client.name} ${surfaceWord(res.surface)} dev bot for a preview${how} · client-success team Cc'd · approve on the email thread`,
      { threadKey },
    );
  } catch (e) {
    // Never let the hand-off take down the message's own processing.
    console.error("devbot dispatch error", (e as Error).message);
  }
}

const sourceName = (channel: string) => ({ slack: "Slack", email: "Email", intake: "Task Hub (Chat/Drop)" }[channel] ?? channel);
