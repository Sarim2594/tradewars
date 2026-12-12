import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  DEFAULT_GAME,
  companyOut,
  gameOut,
  getGame,
  getMyTeam,
  holdingsOf,
  isAdmin,
} from "./lib";

// 'admin', 'team' or 'none' for the logged-in user; null when logged out.
export const myRole = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    if (await isAdmin(ctx)) return "admin";
    if ((await getMyTeam(ctx)) !== null) return "team";
    return "none";
  },
});

// The game and the market. Every logged-in user can read these.
export const state = query({
  args: {},
  handler: async (ctx) => {
    if ((await getAuthUserId(ctx)) === null) return null;
    const game = await getGame(ctx);
    const companies = await ctx.db.query("companies").collect();
    return { game: gameOut(game ?? DEFAULT_GAME), companies: companies.map(companyOut) };
  },
});

// The logged-in team's own data. A team can only ever see its own rows.
export const myTeam = query({
  args: {},
  handler: async (ctx) => {
    const team = await getMyTeam(ctx);
    if (team === null) return null;
    const holdings = await holdingsOf(ctx, team._id);
    const trades = await ctx.db
      .query("trades")
      .withIndex("by_team", (q) => q.eq("teamId", team._id))
      .order("desc")
      .take(1000);
    const rounds = await ctx.db.query("rounds").withIndex("by_round").collect();
    const results = await ctx.db
      .query("roundResults")
      .withIndex("by_team_round", (q) => q.eq("teamId", team._id))
      .collect();
    const refunds = await ctx.db
      .query("refunds")
      .withIndex("by_team", (q) => q.eq("teamId", team._id))
      .order("desc")
      .take(500);
    return {
      team: { id: team._id, name: team.name, username: team.username, cash: team.cash },
      holdings: holdings.map((h) => ({ team_id: h.teamId, company_id: h.companyId, shares: h.shares })),
      trades: trades.map((t) => ({
        id: t._id,
        team_id: t.teamId,
        company_id: t.companyId,
        round: t.round,
        side: t.side,
        shares: t.shares,
        price: t.price,
        amount: t.amount,
        company_name: t.companyName ?? null,
        created_at: new Date(t._creationTime).toISOString(),
      })),
      rounds: rounds.map((r) => ({
        round: r.round,
        headline: r.headline,
        started_at: new Date(r.startedAt).toISOString(),
      })),
      results: results.map((r) => ({
        team_id: r.teamId,
        round: r.round,
        cash: r.cash,
        holdings_value: r.holdingsValue,
        total: r.total,
      })),
      refunds: refunds.map((r) => ({
        id: r._id,
        company_name: r.companyName,
        shares: r.shares,
        price: r.price,
        amount: r.amount,
        round: r.round ?? null,
        created_at: new Date(r._creationTime).toISOString(),
      })),
    };
  },
});

// The server clock, so every device shows the same countdown.
// A mutation (not a query) so the answer is never cached.
export const serverTime = mutation({
  args: {},
  returns: v.number(),
  handler: async () => Date.now(),
});
