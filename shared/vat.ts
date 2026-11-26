/** Amounts are integer minor units. Rate is in basis points: 2000 = 20%. */
export function splitVat(
  amount: number,
  rateBps: number,
  basis: "net" | "gross" = "net",
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount > 1000000000000 ||
    !Number.isInteger(rateBps) ||
    rateBps < 0 ||
    rateBps > 10000
  )
    throw Error("Некорректная сумма или ставка НДС.");
  const a = BigInt(amount),
    rate = BigInt(rateBps);
  const rounded = (n: bigint, d: bigint) => (n + d / 2n) / d;
  const net = basis === "net" ? a : rounded(a * 10000n, 10000n + rate);
  const vat = basis === "net" ? rounded(net * rate, 10000n) : a - net;
  return { net: Number(net), vat: Number(vat), gross: Number(net + vat) };
}
