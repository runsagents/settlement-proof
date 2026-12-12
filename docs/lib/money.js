// One percentage fee, rounded once per sale. Never use floats to compare money.
export function allocation(gross, bps) {
  if (!Number.isSafeInteger(gross) || gross <= 0 || !Number.isInteger(bps) || bps < 0 || bps >= 10000)
    return null;
  const fee = Number((BigInt(gross) * BigInt(bps) + 5000n) / 10000n);
  return { gross, fee, net: gross - fee };
}

export function matchesPosting(lines, expected, reversal = false) {
  if (!expected || lines.length !== 3) return false;
  const sign = reversal ? -1 : 1;
  const targets = {
    processor_clearing: -expected.gross * sign,
    merchant_payable: expected.net * sign,
    fee_revenue: expected.fee * sign,
  };
  return Object.entries(targets).every(([account, amount]) =>
    lines.some((line) => line.account === account && line.amountSignedMinor === amount),
  );
}

export const usd = (cents) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(cents / 100);
