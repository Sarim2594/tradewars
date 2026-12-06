import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import {
  adminUsername,
  fail,
  isAdmin,
  slug,
  fromCents,
  priceMap,
  requireAdmin,
  requireGame,
  round2,
  takeSnapshot,
  toCents,
  tradingOpen,
  valueOf,
} from "./lib";
import { createLogin, ensureGame } from "./setup";

const clean = (s: string | undefined) => (s ?? "").trim();

export const setHeadline = mutation({
  args: { text: v.optional(v.string()) },
  handler: async (ctx, { text }) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    await ctx.db.patch("game", game._id, { headline: text ?? "" });
  },
});

export const extendRound = mutation({
  args: { minutes: v.number() },
  handler: async (ctx, { minutes }) => {
    await requireAdmin(ctx);
    const game = await requireGame(ctx);
    if (game.status === "open" && game.endsAt !== null) {
      await ctx.db.patch("game", game._id, { endsAt: game.endsAt + minutes * 60000 });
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
// Every team with its login password, so the admin can hand them out.
export const teams = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return [];
    const teams = await ctx.db.query("teams").collect();
    return teams
      .map((t) => ({ id: t._id, name: t.name, username: t.username, password: t.password ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const checkAdmin = internalQuery({ args: {}, handler: async (ctx) => await requireAdmin(ctx) });

export const createTeamLogin = internalMutation({
  args: { name: v.string(), password: v.string() },
  handler: async (ctx, { name, password }) => {
    await requireAdmin(ctx);
    await ensureGame(ctx);
    const username = slug(name);
    if (username === "") fail("the name needs at least one letter or digit");
    if (username === adminUsername()) fail("that name is the admin login");
    const teams = await ctx.db.query("teams").collect();
    if (teams.some((t) => t.username === username)) fail("too similar to an existing team");
    const userId = await createLogin(ctx, username, password, 10);
    const game = await requireGame(ctx);
    await ctx.db.insert("teams", { userId, name, username, cash: game.startingCash, password });
  },
});

// Creates one login per team name. Each team starts with the starting cash.
// An action, so that every team is saved on its own: one bad name does not stop the others.
export const createTeams = action({
  args: { names: v.array(v.string()) },
  handler: async (ctx, { names }) => {
    await ctx.runQuery(internal.admin.checkAdmin, {});
    const results: { name: string; ok: boolean; error?: string }[] = [];
    for (const raw of names) {
      const name = raw.trim();
      if (name === "") continue;
      try {
        await ctx.runMutation(internal.admin.createTeamLogin, { name, password: newPassword() });
        results.push({ name, ok: true });
      } catch (e: any) {
        results.push({ name, ok: false, error: String(e?.data ?? e?.message ?? e) });
      }
    }
    return results;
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
    await deleteLogin(ctx, team.userId);
    await ctx.db.delete("teams", team._id);
  },
});

// 10 characters without look-alikes (no 0/o, 1/l/i).
function newPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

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
    if (!(args.price > 0)) fail("Price must be above zero");
    if (await nameTaken(ctx, name)) fail("A company with that name already exists");
    const price = round2(args.price);
    await ctx.db.insert("companies", {
      name,
      sector: clean(args.sector) || "Other",
      price,
      prevPrice: price,
      startPrice: price,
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
    for (const h of holdings) {
      const team = await ctx.db.get("teams", h.teamId);
      if (team !== null && h.shares > 0) {
        await ctx.db.patch("teams", team._id, { cash: fromCents(toCents(team.cash) + h.shares * priceC) });
      }
      await ctx.db.delete("holdings", h._id);
    }
    const trades = await ctx.db
      .query("trades")
      .withIndex("by_company", (q) => q.eq("companyId", company._id))
      .collect();
    for (const t of trades) await ctx.db.delete("trades", t._id);
    await ctx.db.delete("companies", company._id);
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
      c.price = round2(p.price);
      await ctx.db.patch("companies", c._id, { price: c.price });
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
    const game = await requireGame(ctx);
    const now = Date.now();
    if (game.status === "open") {
      if (tradingOpen(game, now)) fail("A round is already open");
      // The previous round ran out of time but was never closed: close it properly first.
      await takeSnapshot(ctx, game.round);
    }
    if (game.round >= game.totalRounds) fail("All rounds are finished");
    if (game.round === 0) {
      const companies = await ctx.db.query("companies").collect();
      if (companies.length === 0) fail("Add at least one company before starting Round 1");
      if (companies.some((c) => !(c.price !== null && c.price > 0))) {
        fail("Set a price for every company before starting Round 1");
      }
    }
    const round = game.round + 1;
    await ctx.db.patch("game", game._id, { round, status: "open", endsAt: now + minutes * 60000 });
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
    for (const table of ["roundResults", "rounds", "trades", "holdings"] as const) {
      for (const row of await ctx.db.query(table).collect()) await ctx.db.delete(table, row._id);
    }
    for (const team of await ctx.db.query("teams").collect()) {
      await ctx.db.patch("teams", team._id, { cash: game.startingCash });
    }
    for (const c of await ctx.db.query("companies").collect()) {
      await ctx.db.patch("companies", c._id, { price: null, prevPrice: null, startPrice: null });
    }
    await ctx.db.patch("game", game._id, {
      round: 0,
      status: "not_started",
      headline: "",
      endsAt: null,
      baselineRound: -1,
    });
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
