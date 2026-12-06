import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { fail, fromCents, getMyTeam, requireGame, toCents, tradingOpen } from "./lib";

// The trade function: all the trading rules live here.
// Convex runs each mutation as one transaction, so two laptops of the same team
// placing orders at the same moment are processed one after the other.
export const placeOrder = mutation({
  args: { companyId: v.string(), side: v.string(), amount: v.number() },
  handler: async (ctx, { companyId, side, amount }) => {
    const team = await getMyTeam(ctx);
    if (team === null) fail("Only team accounts can trade");

    const game = await requireGame(ctx);
    if (!tradingOpen(game, Date.now())) fail("Trading is closed");

    const id = ctx.db.normalizeId("companies", companyId);
    const company = id === null ? null : await ctx.db.get("companies", id);
    if (company === null) fail("Unknown company");
    if (company.price === null) fail("This company has no price yet");

    if (!(amount > 0)) fail("Enter an amount");

    const priceC = toCents(company.price);
    const n = Math.floor(toCents(amount) / priceC);
    if (n < 1) {
      fail(`That amount is less than the price of one share (${company.price.toFixed(2)})`);
    }
    const costC = n * priceC;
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
    } else if (side === "sell") {
      const owned = holding?.shares ?? 0;
      if (n > owned) fail(`You only own ${owned} share(s) of ${company.name}`);
      await ctx.db.patch("holdings", holding!._id, { shares: owned - n });
      await ctx.db.patch("teams", team._id, { cash: fromCents(cashC + costC) });
    } else {
      fail("Invalid order type");
    }

    await ctx.db.insert("trades", {
      teamId: team._id,
      companyId: company._id,
      round: game.round,
      side: side === "buy" ? "buy" : "sell",
      shares: n,
      price: company.price,
      amount: fromCents(costC),
    });

    return { shares: n, cost: fromCents(costC) };
  },
});
