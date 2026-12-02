import { describe, it, expect } from "vitest";
import { detectSurface, isDevBotWork, resolveDevBot, devBotForwardEnabled, teamCc } from "../src/lib/devbot";
import { isDevBotAddress } from "../src/lib/gmail";
import type { Client } from "../src/lib/types";

const c = (id: string, name: string, extra: Partial<Client> = {}): Client => ({
  id, name, scope: "client", slackChannels: [], emailDomains: [], whatsappNumbers: [], boards: {}, clientFacingAck: false, aliases: [], ...extra,
});

describe("dev-bot surface detection", () => {
  it("names the landing page", () => {
    for (const t of ["the landing page hero is wrong", "update the LP copy", "our campaign page CTA", "fix the ad page form"]) expect(detectSurface(t), t).toBe("lp");
  });
  it("names the website", () => {
    for (const t of ["the website footer is broken", "update the homepage", "a bug on the main site", "fix the home page banner"]) expect(detectSurface(t), t).toBe("web");
  });
  it("is unclear when it names neither, or both", () => {
    expect(detectSurface("the booking button is broken")).toBeNull();
    expect(detectSurface("change the price on the website and on the landing page")).toBeNull();
  });
});

describe("dev-bot eligibility", () => {
  it("is bot work when the task routes to dev", () => expect(isDevBotWork("make the button bigger", ["dev"])).toBe(true));
  it("is bot work when the words name a surface, whatever the department", () => expect(isDevBotWork("tweak the landing page", ["seo"])).toBe(true));
  it("is not bot work for non-dev with no surface named", () => expect(isDevBotWork("write a blog post", ["content"])).toBe(false));
});

describe("dev-bot address resolution", () => {
  const both = c("abela", "Abela", { devBotWeb: "develop+abela-web@m.com", devBotLp: "develop+abela-lp@m.com" });
  const lpOnly = c("lms", "Leicester MediSpa", { devBotLp: "develop+lms-lp@m.com" });
  const webDefault = c("hoh", "House Of Health", { devBotWeb: "develop+hoh-web@m.com", devBotLp: "develop+hoh-lp@m.com" });
  const lpDefault = c("ted", "The Eye Doctor", { devBotWeb: "develop+ted-web@m.com", devBotLp: "develop+ted-lp@m.com", devBotDefault: "lp" });

  it("explicit surface wins", () => {
    expect(resolveDevBot(both, "the landing page hero")).toMatchObject({ to: "develop+abela-lp@m.com", surface: "lp", how: "explicit" });
    expect(resolveDevBot(both, "the website footer")).toMatchObject({ to: "develop+abela-web@m.com", surface: "web", how: "explicit" });
  });
  it("unclear falls to the website by default", () => {
    expect(resolveDevBot(webDefault, "the booking button is broken")).toMatchObject({ to: "develop+hoh-web@m.com", surface: "web", how: "default" });
  });
  it("unclear honours a client's lp default", () => {
    expect(resolveDevBot(lpDefault, "the booking button is broken")).toMatchObject({ to: "develop+ted-lp@m.com", surface: "lp", how: "default" });
  });
  it("a single-bot client gets its only bot when unclear", () => {
    expect(resolveDevBot(lpOnly, "the booking button is broken")).toMatchObject({ to: "develop+lms-lp@m.com", surface: "lp", how: "only_bot" });
  });
  it("an explicit surface with no bot is left for the team (never rerouted to the other bot)", () => {
    // LMS has only an LP bot; an explicit website task must not be sent to the LP bot.
    expect(resolveDevBot(lpOnly, "the website homepage banner is broken")).toMatchObject({ skip: "no_bot_for_surface", surface: "web" });
  });
});

describe("dev-bot switch and loop guard", () => {
  it("is off unless DEV_BOT_FORWARD is explicitly true", () => {
    const prev = process.env.DEV_BOT_FORWARD;
    delete process.env.DEV_BOT_FORWARD; expect(devBotForwardEnabled()).toBe(false);
    process.env.DEV_BOT_FORWARD = "false"; expect(devBotForwardEnabled()).toBe(false);
    process.env.DEV_BOT_FORWARD = "true"; expect(devBotForwardEnabled()).toBe(true);
    if (prev === undefined) delete process.env.DEV_BOT_FORWARD; else process.env.DEV_BOT_FORWARD = prev;
  });
  it("recognises a dev-bot address so the bot's replies are never read as asks", () => {
    expect(isDevBotAddress("develop+abela-web@mangoeyesagency.com")).toBe(true);
    expect(isDevBotAddress("develop@mangoeyesagency.com")).toBe(true);
    expect(isDevBotAddress("Dr Mehta <develop+hoh-lp@mangoeyesagency.com>".match(/<([^>]+)>/)![1])).toBe(true);
    expect(isDevBotAddress("priya@clinicx.co.uk")).toBe(false);
    expect(isDevBotAddress("developer@somewhere.com")).toBe(false);
  });
  it("teamCc falls back to the known client-success group", () => {
    const prev = process.env.DEV_BOT_TEAM_CC; delete process.env.DEV_BOT_TEAM_CC;
    expect(teamCc()).toMatch(/@/);
    if (prev !== undefined) process.env.DEV_BOT_TEAM_CC = prev;
  });
});
