import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Money is stored as plain numbers with at most 2 decimals (rounded through cents in lib.ts).
const money = v.number();
const maybeMoney = v.union(v.number(), v.null());

export default defineSchema({
  // One row per login. Convex Auth stores the username and password hash in its own components.
  users: defineTable({
    username: v.string(),
    // Admin only: a fingerprint of the ADMIN_USERNAME / ADMIN_PASSWORD it was last set from.
    adminKey: v.optional(v.string()),
  }),

  // A single row holding the state of the competition.
  game: defineTable({
    round: v.number(),
    totalRounds: v.number(),
    status: v.union(
      v.literal("not_started"),
      v.literal("open"),
      v.literal("closed"),
      v.literal("finished"),
    ),
    headline: v.string(),
    endsAt: v.union(v.number(), v.null()), // milliseconds since 1970
    startingCash: money,
    baselineRound: v.number(),
    graceSeconds: v.number(),
    // True once the headline for the next round is published; starting a round needs it.
    newsReady: v.optional(v.boolean()),
    // How far trades move prices: % per 100,000 traded (see market.ts). 0 turns it off.
    impactPct: v.optional(v.number()),
  }),

  companies: defineTable({
    name: v.string(),
    sector: v.string(),
    price: maybeMoney, // empty until the admin sets it
    prevPrice: maybeMoney,
    startPrice: maybeMoney,
    // The price before rounding to cents, so many small trades add up (see market.ts).
    exactPrice: v.optional(v.number()),
  }),

  teams: defineTable({
    userId: v.id("users"),
    name: v.string(),
    username: v.string(),
    cash: money,
  }).index("by_user", ["userId"]),

  admins: defineTable({ userId: v.id("users") }).index("by_user", ["userId"]),

  holdings: defineTable({
    teamId: v.id("teams"),
    companyId: v.id("companies"),
    shares: v.number(),
  })
    .index("by_team_company", ["teamId", "companyId"])
    .index("by_company", ["companyId"]),

  trades: defineTable({
    teamId: v.id("teams"),
    companyId: v.id("companies"),
    round: v.number(),
    side: v.union(v.literal("buy"), v.literal("sell")),
    shares: v.number(),
    price: money,
    amount: money,
    // Kept on the trade so it still shows by name after the company is removed.
    companyName: v.optional(v.string()),
  })
    .index("by_team", ["teamId"])
    .index("by_company", ["companyId"]),

  // Money given back to a team when the admin removes a company it held shares in.
  refunds: defineTable({
    teamId: v.id("teams"),
    companyName: v.string(),
    shares: v.number(),
    price: money,
    amount: money,
    round: v.optional(v.number()), // the round number when it happened
  }).index("by_team", ["teamId"]),

  rounds: defineTable({
    round: v.number(),
    headline: v.string(),
    startedAt: v.number(),
  }).index("by_round", ["round"]),

  roundResults: defineTable({
    teamId: v.id("teams"),
    round: v.number(),
    cash: money,
    holdingsValue: money,
    total: money,
  })
    .index("by_team_round", ["teamId", "round"])
    .index("by_round", ["round"]),
});
