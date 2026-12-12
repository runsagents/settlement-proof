import { allocation, matchesPosting, usd } from "./money.js";
import { readSource, sources } from "./cases.js";

export const outcomes = {
  REJECTED: ["Payout rejected", "Payout operations", "bank"],
  DUPLICATE: ["Duplicate ledger posting", "Ledger operations", "ledger"],
  FEE_ERROR: ["Incorrect commission", "Merchant finance", "ledger"],
  CONFLICT: ["Conflicting payout records", "Payment operations", "bank"],
  CREDITED: ["Bank credit confirmed", null, "bank"],
  PENDING: ["Payout pending", null, "bank"],
  UNKNOWN: ["Insufficient evidence", "Payment operations", "bank"],
  ASK: ["Order number needed", null, null],
};

export function decision(ticket, records) {
  const { processor: p, ledger: l, agreement: a, bank: b } = records;
  const expected = allocation(p?.gross, a?.feeBps);
  const net = expected ? usd(expected.net) : null;
  const finish = (code, description, reply, next, focus) => {
    const [title, owner, source] = outcomes[code];
    return { code, title, owner, focus: focus ?? source, description, reply, next, expected };
  };
  const uncertain = (reason, source) =>
    finish(
      "UNKNOWN",
      reason,
      "We need to verify the payout records before we can confirm receipt. Please keep your order reference handy.",
      "Obtain a matching source record before confirming any movement of funds.",
      source,
    );
  const conflict = (reason, source) =>
    finish(
      "CONFLICT",
      reason,
      "The records for your order disagree. We need to trace the transfer before confirming the outcome. Please do not submit a second request.",
      "Trace the transfer with the provider. Hold any retry until the records agree.",
      source,
    );

  if (!ticket.order)
    return finish(
      "ASK",
      "No order is linked to this enquiry.",
      "Could you share the order number from your receipt? Please leave out bank and card details.",
      "Wait for an order number before looking up payment records.",
    );
  for (const name of Object.keys(sources)) {
    const r = records[name];
    if (!r?.id)
      return uncertain("No matching " + sources[name].toLowerCase() + " record is available.", name);
    if (
      r.merchantId !== ticket.merchantId ||
      r.currency !== "USD" ||
      (name !== "agreement" && (r.order !== ticket.order || r.payment !== p.id))
    ) {
      return conflict(
        "The " +
          sources[name].toLowerCase() +
          " record belongs to a different payment, merchant or currency.",
        name,
      );
    }
  }
  if (
    p.status !== "SETTLED" ||
    !["PAID", "SENT"].includes(p.transfer) ||
    !expected ||
    l.status !== "POSTED" ||
    !Array.isArray(l.lines) ||
    !l.lines.length ||
    !p.transferId ||
    !a.beneficiary ||
    !b.beneficiary ||
    !b.transferId ||
    !Number.isSafeInteger(b.amount) ||
    b.amount <= 0
  ) {
    return uncertain("The payment, fee, posting or transfer details are incomplete.");
  }
  if (b.transferId !== p.transferId || a.beneficiary !== b.beneficiary) {
    return conflict("The bank reference or beneficiary differs from the expected transfer.", "bank");
  }
  const lines = l.lines;
  const ids = new Set(lines.map((line) => line?.id));
  if (
    lines.some((line) => !line?.id || !Number.isSafeInteger(line.amountSignedMinor)) ||
    ids.size !== lines.length
  ) {
    return uncertain("Ledger entries have missing or repeated identifiers, or invalid amounts.", "ledger");
  }
  const sum = (name) =>
    lines.filter((x) => x.account === name).reduce((n, x) => n + BigInt(x.amountSignedMinor), 0n);
  const netPosted = sum("merchant_payable");
  const feePosted = sum("fee_revenue");
  const clearing = sum("processor_clearing");
  if (
    lines.some((x) => !["processor_clearing", "merchant_payable", "fee_revenue"].includes(x.account)) ||
    clearing + netPosted + feePosted !== 0n
  )
    return conflict("The journal does not balance across the expected accounts.", "ledger");
  if ((p.transfer === "PAID" && b.status !== "CREDITED") || (b.status === "CREDITED" && b.reason)) {
    return conflict(
      "The provider reports a completed payout. The bank record does not support that claim.",
      "bank",
    );
  }
  if (!["CREDITED", "REJECTED", "PENDING"].includes(b.status))
    return uncertain("The bank status is unknown.");
  if (
    lines.length === 6 &&
    lines.every(
      (x) =>
        lines.filter((y) => y.account === x.account && y.amountSignedMinor === x.amountSignedMinor)
          .length === 2,
    ) &&
    matchesPosting([...new Map(lines.map((x) => [x.account, x])).values()], expected)
  ) {
    return finish(
      "DUPLICATE",
      "Two " +
        net +
        " credits were posted for a single " +
        usd(expected.gross) +
        " sale. The journal still balances.",
      "We found two entries for one sale in your statement. " +
        (b.status === "CREDITED" && b.amount === expected.net
          ? "The bank record shows one credit of " + net + ". "
          : "We cannot confirm two deposits. ") +
        "The duplicate entry needs manual review.",
      "Compare both journal batches with the bank transfer before adjusting any balance.",
    );
  }
  if (
    lines.length !== 3 ||
    clearing !== -BigInt(expected.gross) ||
    new Set(lines.map((x) => x.account)).size !== 3 ||
    netPosted < 0n ||
    feePosted < 0n
  ) {
    return conflict("The journal does not represent one full sale.", "ledger");
  }
  if (!matchesPosting(lines, expected)) {
    if (BigInt(b.amount) !== netPosted)
      return conflict(
        "The ledger credits " +
          usd(Number(netPosted)) +
          ". The agreement requires " +
          net +
          ", and the bank record shows " +
          usd(b.amount) +
          ".",
        "ledger",
      );
    const actual = usd(Number(feePosted));
    const delta = usd(Math.abs(Number(feePosted) - expected.fee));
    return finish(
      "FEE_ERROR",
      "The ledger shows a " +
        actual +
        " fee. The agreement specifies " +
        usd(expected.fee) +
        ", a " +
        delta +
        " difference.",
      "Your agreement sets the fee at " +
        a.feeBps / 100 +
        "% (" +
        usd(expected.fee) +
        "). Our statement shows " +
        actual +
        ". The " +
        delta +
        " difference needs review before any adjustment.",
      "Check the agreement version and fee calculation. A reviewer must approve any correction.",
    );
  }
  if (b.amount !== expected.net)
    return conflict("The bank amount differs from the contracted net payout.", "bank");
  if (b.status === "REJECTED") {
    const details = b.reason === "BENEFICIARY_DETAILS_MISMATCH";
    const closed = b.reason === "ACCOUNT_CLOSED";
    const reason = details
      ? " because the beneficiary details did not match"
      : closed
        ? " because the account was closed"
        : "";
    return finish(
      "REJECTED",
      "The sale settled. The bank rejected the " + net + " payout" + reason + ".",
      "Your " +
        usd(p.gross) +
        " sale went through. Your payout after fees was " +
        net +
        ". The bank rejected the transfer" +
        reason +
        ". Please check your payout details in the merchant portal.",
      "Verify the rejection and beneficiary details through the secure portal. Require approval before a retry.",
    );
  }
  if (b.status === "PENDING")
    return finish(
      "PENDING",
      "The bank is still processing the " + net + " transfer.",
      "Your " +
        net +
        " payout is still processing. We cannot confirm receipt yet. Please do not submit a second request.",
      "Wait for the bank's final status. Do not retry a pending transfer.",
    );
  return finish(
    "CREDITED",
    "The bank confirms a " + net + " credit to the expected beneficiary. The fee and ledger agree.",
    "The bank recorded a credit of " +
      net +
      " for order #" +
      ticket.order +
      " after a " +
      usd(expected.fee) +
      " fee. If it is missing from your statement, please contact support with this order number.",
    "Review the matching records before sharing the confirmation.",
  );
}

export function rules(item) {
  const names = item.ticket.order ? Object.keys(sources) : [];
  const records = Object.fromEntries(names.map((k) => [k, readSource(item, k)]));
  return { records, result: decision(item.ticket, records) };
}
