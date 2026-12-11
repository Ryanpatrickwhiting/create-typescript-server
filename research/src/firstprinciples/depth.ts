/** Prices are in dollars per minimum unit. Return null if the displayed side is short. */
export function displayedCost(
  levels: readonly (readonly [number, number])[],
  side: "bids" | "asks",
  units: number,
): number | null {
  if (!Number.isSafeInteger(units) || units < 1) throw new RangeError("positive whole units required");
  const sorted = [...levels].sort(([a], [b]) => side === "bids" ? b - a : a - b);
  let remaining = units, value = 0;
  for (const [price, size] of sorted) {
    if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(size) || size < 0)
      throw new RangeError("invalid level");
    const used = Math.min(remaining, size);
    remaining -= used;
    value += price * used;
    if (remaining === 0) return value;
  }
  return null;
}
