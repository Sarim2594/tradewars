// Supply and demand: every trade moves the company's price.
// Pure functions with no Convex imports, so the order screen (src/Dashboard.jsx) can show the
// exact same quote the server will charge.
//
// The rule: trading IMPACT_STEP of money (100,000) in one company moves its price by `impactPct`
// percent (1% by default): buys push it up, sells push it down. Many small trades by many teams add
// up the same way one big trade does, because the unrounded price is kept between trades.
//
// An order fills at the price AFTER its own impact (a big buy pays a bit more, a big sell gets a bit
// less). So no team can raise its own portfolio value just by buying, and buying then selling the
// same shares straight away always loses a little.

export const IMPACT_STEP = 100000;
export const DEFAULT_IMPACT_PCT = 1;
export const MAX_IMPACT_PCT = 10;

const cents = (x: number) => Math.round(x * 100);

// Growth rate of the price per unit of money traded.
function rate(impactPct: number) {
  return impactPct > 0 ? Math.log(1 + impactPct / 100) / IMPACT_STEP : 0;
}

// The unrounded price after trading `shares` shares starting from `price`.
export function priceAfter(price: number, shares: number, side: "buy" | "sell", impactPct: number) {
  const move = rate(impactPct) * price * shares;
  return price * Math.exp(side === "buy" ? move : -move);
}

// Fill price per share in cents (at least 1 cent).
function fillCents(price: number, shares: number, side: "buy" | "sell", impactPct: number) {
  return Math.max(1, cents(priceAfter(price, shares, side, impactPct)));
}

export type Quote = {
  shares: number; // whole shares the order trades (0 if the amount is too small)
  fillCents: number; // price per share it fills at, in cents
  totalCents: number; // shares x fill price, in cents
  newPrice: number; // unrounded price after the trade
};

// What an order of `amount` (money) would do.
// Buy: the most whole shares whose total cost (at the fill price) fits in `amount`.
// Sell: amount / current price whole shares (as before); the money received is at the fill price.
export function quote(price: number, side: "buy" | "sell", amount: number, impactPct: number): Quote {
  const none = { shares: 0, fillCents: 0, totalCents: 0, newPrice: price };
  const priceC = Math.max(1, cents(price));
  const budgetC = cents(amount);
  if (!(price > 0) || !(budgetC > 0)) return none;
  let n = Math.floor(budgetC / priceC);
  if (side === "buy") {
    // Cost grows with n, so search for the largest n that fits.
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (mid * fillCents(price, mid, "buy", impactPct) <= budgetC) lo = mid;
      else hi = mid - 1;
    }
    n = lo;
  }
  if (n < 1) return none;
  const f = fillCents(price, n, side, impactPct);
  return { shares: n, fillCents: f, totalCents: n * f, newPrice: priceAfter(price, n, side, impactPct) };
}
