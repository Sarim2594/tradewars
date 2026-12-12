import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { fail, fromCents, getMyTeam, requireGame, round2, toCents, tradingOpen } from "./lib";
import { DEFAULT_IMPACT_PCT, quote } from "./market";

const MAX_ORDERS_PER_MINUTE = 20;

// The trade function: all the trading rules live here.
// Convex runs each mutation as one transaction, so two laptops of the same team
// placing orders at the same moment are processed one after the other.
export const placeOrder = mutation({
  args: { companyId: v.string(), side: v.string(), amount: v.number() },
  handler: async (ctx, { companyId, side, amount }) => {
    const team = await getMyTeam(ctx);
    if (team === null) fail("Only team accounts can trade");

    // At most 20 orders a minute per team, so a script cannot flood the trades table.
    const recent = await ctx.db
      .query("trades")
      .withIndex("by_team", (q) => q.eq("teamId", team._id))
      .order("desc")
      .take(MAX_ORDERS_PER_MINUTE);
    if (recent.length === MAX_ORDERS_PER_MINUTE && Date.now() - recent[MAX_ORDERS_PER_MINUTE - 1]._creationTime < 60_000) {
      fail("Too many orders. Wait a minute.");
    }

    const game = await requireGame(ctx);
    if (!tradingOpen(game, Date.now())) fail("Trading is closed");

    const id = ctx.db.normalizeId("companies", companyId);
    const company = id === null ? null : await ctx.db.get("companies", id);
    if (company === null) fail("Unknown company");
    if (company.price === null) fail("This company has no price yet");

    if (!(amount > 0)) fail("Enter an amount");
    if (side !== "buy" && side !== "sell") fail("Invalid order type");

    // Supply and demand: the order moves the price, and fills at the price after its own move.
    const impactPct = game.impactPct ?? DEFAULT_IMPACT_PCT;
    const exact = company.exactPrice ?? company.price;
    if (!(toCents(exact) > 0)) fail("This company has no valid price");
    const quoted = quote(exact, side, amount, impactPct);
    const n = quoted.shares;
    if (n < 1) {
      fail(`That amount is less than the price of one share (${fromCents(Math.max(1, toCents(exact))).toFixed(2)})`);
    }
    const costC = quoted.totalCents;
    const fill = fromCents(quoted.fillCents);
    const cashC = toCents(team.cash);

    const holding = await ctx.db
      .query("holdings")
      .withIndex("by_team_company", (q) => q.eq("teamId", team._id).eq("companyId", company._id))
      .unique();

    if (side === "buy") {
      if (costC > cashC) fail("Not enough cash");
      await ctx.db.patch("teams", team._id, { cash: fromCents(cashC - costC) });
      if (holding === null) {
        await ctx.db.insert("holdings", { teamId: team._id, companyId: company._id, shares: n });
      } else {
        await ctx.db.patch("holdings", holding._id, { shares: holding.shares + n });
      }
    } else {
      const owned = holding?.shares ?? 0;
      if (n > owned) fail(`You only own ${owned} share(s) of ${company.name}`);
      await ctx.db.patch("holdings", holding!._id, { shares: owned - n });
      await ctx.db.patch("teams", team._id, { cash: fromCents(cashC + costC) });
    }

    // The new price everyone sees. The unrounded one is kept so small trades add up.
    const newExact = Math.max(0.01, quoted.newPrice);
    await ctx.db.patch("companies", company._id, { price: Math.max(0.01, round2(newExact)), exactPrice: newExact });

    await ctx.db.insert("trades", {
      teamId: team._id,
      companyId: company._id,
      round: game.round,
      side,
      shares: n,
      price: fill,
      amount: fromCents(costC),
      companyName: company.name,
    });

    return { shares: n, cost: fromCents(costC), price: fill };
  },
});
