import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import {
  adminUsername,
  checkedMinutes,
  checkedPrice,
  fail,
  isAdmin,
  slug,
  fromCents,
  priceMap,
  requireAdmin,
  requireGame,
  takeSnapshot,
  toCents,
  tradingOpen,
  valueOf,
} from "./lib";
import { MAX_IMPACT_PCT } from "./market";
import { createLogin, ensureGame, setPassword } from "./setup";

// Shortest password an admin can give a team (the login check itself needs at least 8).
const MIN_TEAM_PASSWORD = 8;

const clean = (s: string | undefined) => (s ?? "").trim();

// Publishes the headline for the next round. Starting a round needs one, and the headline
// cannot change while a round is still trading.
export const setHeadline = mutation({
  args: { text: v.optional(v.string()) },
  handler: async (ctx, { text }) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    if (tradingOpen(game, Date.now())) {
      fail(`Round ${game.round} is still running. Publish the next headline after it ends.`);
    }
    const headline = clean(text);
    await ctx.db.patch("game", game._id, { headline, newsReady: headline !== "" });
  },
});

// How strongly trades move prices: % per 100,000 traded. 0 turns it off.
export const setImpact = mutation({
  args: { pct: v.number() },
  handler: async (ctx, { pct }) => {
    await requireAdmin(ctx);
    if (!Number.isFinite(pct) || pct < 0 || pct > MAX_IMPACT_PCT) {
      fail(`Enter a price impact from 0 to ${MAX_IMPACT_PCT}`);
    }
    const game = await requireGame(ctx);
    await ctx.db.patch("game", game._id, { impactPct: Math.round(pct * 100) / 100 });
  },
});

export const extendRound = mutation({
  args: { minutes: v.number() },
  handler: async (ctx, { minutes }) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    if (game.status === "open" && game.endsAt !== null) {
      await ctx.db.patch("game", game._id, { endsAt: game.endsAt + checkedMinutes(minutes) * 60000 });
    }
  },
});

// Cash plus the current value of shares held, best first.
// Live queries return an empty list (instead of an error) when the caller is not an admin,
// e.g. for a moment while the admin is logging out.
export const leaderboard = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return [];
    const prices = await priceMap(ctx);
    const teams = await ctx.db.query("teams").collect();
    const rows = [];
    for (const team of teams) {
      const v = await valueOf(ctx, team, prices);
      rows.push({ team_name: team.name, cash: v.cash, holdings_value: v.holdingsValue, total: v.total });
    }
    return rows.sort((a, b) => b.total - a.total || a.team_name.localeCompare(b.team_name));
  },
});

// Every team's value at the end of every round, for the CSV export.
export const roundResults = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const teams = new Map((await ctx.db.query("teams").collect()).map((t) => [t._id, t.name]));
    const results = await ctx.db.query("roundResults").collect();
    return results
      .filter((r) => teams.has(r.teamId))
      .map((r) => ({
        team_name: teams.get(r.teamId)!,
        round_no: r.round,
        cash: r.cash,
        holdings_value: r.holdingsValue,
        total: r.total,
      }))
      .sort((a, b) => a.team_name.localeCompare(b.team_name) || a.round_no - b.round_no);
  },
});

// ---------- Teams and their logins ----------
// Every team (names only: passwords are stored hashed and can never be read back).
export const teams = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return [];
    const teams = await ctx.db.query("teams").collect();
    return teams
      .map((t) => ({ id: t._id, name: t.name, username: t.username }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

// Creates one team with the password the admin typed (stored only as a secure hash).
// The team starts with the starting cash.
export const createTeam = mutation({
  args: { name: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await ensureGame(ctx);
    const name = args.name.trim();
    const username = slug(name);
    if (username === "") fail("The team name needs at least one letter or digit");
    if (username === adminUsername()) fail("That name is the admin login");
    const teams = await ctx.db.query("teams").collect();
    if (teams.some((t) => t.username === username)) fail("A team with that name (or one too similar) already exists");
    const userId = await createLogin(ctx, username, args.password, MIN_TEAM_PASSWORD);
    const game = await requireGame(ctx);
    await ctx.db.insert("teams", { userId, name, username, cash: game.startingCash });
    return { name };
  },
});

// Sets a new password for a team and logs the team out everywhere,
// so the old password and any open session stop working at once.
export const resetTeamPassword = mutation({
  args: { id: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const id = ctx.db.normalizeId("teams", args.id);
    const team = id === null ? null : await ctx.db.get("teams", id);
    if (team === null) fail("Unknown team");
    await setPassword(ctx, team.userId, args.password, MIN_TEAM_PASSWORD);
    const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId: team.userId });
    if (sessions.length > 0) {
      await ctx.runMutation(components.auth.public.revokeSessions, {
        sessionIds: sessions.map((s) => s.sessionId),
      });
    }
    return { name: team.name };
  },
});

// Removes a team, its login, its trades and its history.
export const removeTeam = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const id = ctx.db.normalizeId("teams", args.id);
    const team = id === null ? null : await ctx.db.get("teams", id);
    if (team === null) return;
    for (const h of await ctx.db.query("holdings").withIndex("by_team_company", (q) => q.eq("teamId", team._id)).collect()) {
      await ctx.db.delete("holdings", h._id);
    }
    for (const t of await ctx.db.query("trades").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect()) {
      await ctx.db.delete("trades", t._id);
    }
    for (const r of await ctx.db.query("roundResults").withIndex("by_team_round", (q) => q.eq("teamId", team._id)).collect()) {
      await ctx.db.delete("roundResults", r._id);
    }
    for (const r of await ctx.db.query("refunds").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect()) {
      await ctx.db.delete("refunds", r._id);
    }
    await deleteLogin(ctx, team.userId);
    await ctx.db.delete("teams", team._id);
  },
});

// ---------- Company management ----------
async function nameTaken(ctx: MutationCtx, name: string, except?: Id<"companies">) {
  const all = await ctx.db.query("companies").collect();
  return all.some((c) => c._id !== except && c.name.toLowerCase() === name.toLowerCase());
}

export const addCompany = mutation({
  args: { name: v.string(), sector: v.string(), price: v.number() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const name = clean(args.name);
    if (name === "") fail("Enter a company name");
    const price = checkedPrice(args.price);
    if (await nameTaken(ctx, name)) fail("A company with that name already exists");
    await ctx.db.insert("companies", {
      name,
      sector: clean(args.sector) || "Other",
      price,
      prevPrice: price,
      startPrice: price,
      exactPrice: price,
    });
  },
});

export const updateCompany = mutation({
  args: { id: v.string(), name: v.string(), sector: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const name = clean(args.name);
    if (name === "") fail("Company name cannot be empty");
    const id = ctx.db.normalizeId("companies", args.id);
    if (id === null) return;
    if (await nameTaken(ctx, name, id)) fail("A company with that name already exists");
    await ctx.db.patch("companies", id, { name, sector: clean(args.sector) || "Other" });
  },
});

// Removing a company refunds every team the current value of its shares first.
// Each refund is recorded, so the team gets a notice and sees it in its history.
// The company's trades are kept (with its name) so the teams' history stays complete.
export const deleteCompany = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    if (game.status === "open") fail("Close the open round before removing a company");
    const id = ctx.db.normalizeId("companies", args.id);
    const company = id === null ? null : await ctx.db.get("companies", id);
    if (company === null) return;
    const priceC = toCents(company.price ?? 0);
    const holdings = await ctx.db
      .query("holdings")
      .withIndex("by_company", (q) => q.eq("companyId", company._id))
      .collect();
    let refundedTeams = 0;
    let refundedC = 0;
    for (const h of holdings) {
      const team = await ctx.db.get("teams", h.teamId);
      if (team !== null && h.shares > 0) {
        const amountC = h.shares * priceC;
        await ctx.db.patch("teams", team._id, { cash: fromCents(toCents(team.cash) + amountC) });
        await ctx.db.insert("refunds", {
          teamId: team._id,
          companyName: company.name,
          shares: h.shares,
          price: fromCents(priceC),
          amount: fromCents(amountC),
          round: game.round,
        });
        refundedTeams += 1;
        refundedC += amountC;
      }
      await ctx.db.delete("holdings", h._id);
    }
    // The trades stay in every team's history: record the name, since the company row goes.
    const trades = await ctx.db
      .query("trades")
      .withIndex("by_company", (q) => q.eq("companyId", company._id))
      .collect();
    for (const t of trades) {
      if (t.companyName !== company.name) await ctx.db.patch("trades", t._id, { companyName: company.name });
    }
    await ctx.db.delete("companies", company._id);
    return { teams: refundedTeams, amount: fromCents(refundedC) };
  },
});

// ---------- Prices and rounds ----------
export const setPrices = mutation({
  args: { prices: v.array(v.object({ id: v.string(), price: v.number() })) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    const now = Date.now();
    // Save the finished round's results before any price moves.
    if (game.round >= 1 && !tradingOpen(game, now)) {
      await takeSnapshot(ctx, game.round);
    }
    const companies = await ctx.db.query("companies").collect();
    if (game.baselineRound !== game.round) {
      for (const c of companies) {
        c.prevPrice = c.price;
        await ctx.db.patch("companies", c._id, { prevPrice: c.price });
      }
      await ctx.db.patch("game", game._id, { baselineRound: game.round });
    }
    for (const p of args.prices) {
      const c = companies.find((x) => x._id === p.id);
      if (c === undefined || !(p.price > 0)) continue;
      c.price = checkedPrice(p.price, `The price of ${c.name}`);
      await ctx.db.patch("companies", c._id, { price: c.price, exactPrice: c.price });
    }
    // Prices set before Round 1 become the starting prices.
    if (game.round === 0) {
      for (const c of companies) {
        if (c.price !== null) {
          await ctx.db.patch("companies", c._id, { startPrice: c.price, prevPrice: c.price });
        }
      }
    }
  },
});

export const startRound = mutation({
  args: { minutes: v.optional(v.number()) },
  handler: async (ctx, { minutes = 15 }) => {
    await requireAdmin(ctx);
    checkedMinutes(minutes);
    const game = await requireGame(ctx);
    const now = Date.now();
    if (game.status === "open") {
      if (tradingOpen(game, now)) fail("A round is already open");
      // The previous round ran out of time but was never closed: close it properly first.
      await takeSnapshot(ctx, game.round);
    }
    if (game.round >= game.totalRounds) fail("All rounds are finished");
    const companies = await ctx.db.query("companies").collect();
    if (game.round === 0) {
      if (companies.length === 0) fail("Add at least one company before starting Round 1");
      if (companies.some((c) => !(c.price !== null && c.price > 0))) {
        fail("Set a price for every company before starting Round 1");
      }
    }
    if (game.newsReady !== true || game.headline.trim() === "") {
      fail(`Publish the headline for Round ${game.round + 1} before starting it`);
    }
    // No prices were applied during the break: the "Change" column then counts from the
    // price at the end of the last round (trades move prices during a round).
    if (game.round >= 1 && game.baselineRound !== game.round) {
      for (const c of companies) await ctx.db.patch("companies", c._id, { prevPrice: c.price });
    }
    const round = game.round + 1;
    await ctx.db.patch("game", game._id, {
      round,
      status: "open",
      endsAt: now + minutes * 60000,
      newsReady: false,
      baselineRound: game.round,
    });
    const existing = await ctx.db
      .query("rounds")
      .withIndex("by_round", (q) => q.eq("round", round))
      .unique();
    if (existing === null) {
      await ctx.db.insert("rounds", { round, headline: game.headline, startedAt: now });
    } else {
      await ctx.db.patch("rounds", existing._id, { headline: game.headline, startedAt: now });
    }
  },
});

export const closeRound = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    if (game.status !== "open") return;
    await ctx.db.patch("game", game._id, {
      status: game.round >= game.totalRounds ? "finished" : "closed",
      endsAt: Date.now(),
    });
    await takeSnapshot(ctx, game.round);
  },
});

// Starts the competition over, e.g. after a practice run.
// Kept: the teams (names and logins, so everyone stays logged in), the admin login, and the companies' names and sectors.
// Cleared: prices, rounds, headlines, trades, shares and round history. Every team gets the starting cash back.
export const resetGame = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    await clearGameRows(ctx);
    for (const team of await ctx.db.query("teams").collect()) {
      await ctx.db.patch("teams", team._id, { cash: game.startingCash });
    }
    for (const c of await ctx.db.query("companies").collect()) {
      await ctx.db.patch("companies", c._id, { price: null, prevPrice: null, startPrice: null, exactPrice: undefined });
    }
    await ctx.db.patch("game", game._id, {
      round: 0,
      status: "not_started",
      headline: "",
      endsAt: null,
      baselineRound: -1,
      newsReady: false,
    });
  },
});

// Deletes the game's rows in batches, so a reset works however many trades there are
// (one Convex transaction can only write about 16,000 documents). Whatever is left
// is deleted by follow-up runs scheduled right away.
const RESET_BATCH = 4000;
const RESET_TABLES = ["holdings", "refunds", "roundResults", "rounds", "trades"] as const;

async function clearGameRows(ctx: MutationCtx) {
  let budget = RESET_BATCH;
  for (const table of RESET_TABLES) {
    const rows = await ctx.db.query(table).take(budget + 1);
    const batch = rows.slice(0, budget);
    for (const row of batch) await ctx.db.delete(table, row._id);
    budget -= batch.length;
    if (rows.length > batch.length || budget === 0) {
      await ctx.scheduler.runAfter(0, internal.admin.continueReset, {});
      return;
    }
  }
}

export const continueReset = internalMutation({
  args: {},
  handler: async (ctx) => {
    await clearGameRows(ctx);
  },
});

export async function deleteLogin(ctx: MutationCtx, userId: Id<"users">) {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  if (sessions.length > 0) {
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map((s) => s.sessionId),
    });
  }
  await ctx.runMutation(components.authUsername.public.deleteUsername, { userId });
  await ctx.db.delete("users", userId);
}
