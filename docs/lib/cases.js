// Fictional records. Enter postings separately from the agreement so a bad split is observable.
export const sources = {
  processor: "Payment processor",
  agreement: "Merchant agreement",
  ledger: "Internal ledger",
  bank: "Bank payout",
};

function entry(id, amountSignedMinor, account) {
  return { id, account, amountSignedMinor };
}

function posting(id, merchant, fee) {
  return [
    entry(id + "-1", -merchant - fee, "processor_clearing"),
    entry(id + "-2", merchant, "merchant_payable"),
    entry(id + "-3", fee, "fee_revenue"),
  ];
}

function makeCase({
  id,
  merchant,
  title,
  message,
  time,
  priority,
  order,
  gross,
  rate,
  credits,
  transfer,
  bankStatus,
  bankAmount,
  reason = null,
  receiver,
  reference = order,
}) {
  const merchantId = "M-" + id;
  const beneficiary = "BEN-" + id;
  const payment = "PAY-" + order;
  const link = { order, merchantId, payment, currency: "USD" };
  const transferId = "TR-" + id;
  const ticket = { id, merchant, title, time, priority, message, merchantId, order: reference };
  const records = {
    processor: { ...link, id: payment, status: "SETTLED", gross, transfer, transferId },
    agreement: { id: "AGR-" + id, merchantId, currency: "USD", beneficiary, feeBps: rate },
    ledger: {
      ...link,
      id: "JRN-" + id,
      status: "POSTED",
      lines: credits.flatMap(([net, fee], i) => posting(id + "-" + (i + 1), net, fee)),
    },
    bank: bankStatus
      ? {
          ...link,
          id: "BNK-" + id,
          transferId,
          beneficiary: receiver ?? beneficiary,
          amount: bankAmount,
          status: bankStatus,
          reason,
        }
      : null,
  };
  return { ticket, records };
}

export const cases = [
  makeCase({
    id: "1048",
    merchant: "Northstar Electronics",
    priority: "High",
    time: "10:42",
    title: "Missing payout",
    order: "8421",
    message:
      "We sold a laptop for $1,000 three days ago. Order #8421 shows as paid, but the money hasn't reached our bank. Can you check?",
    gross: 100000,
    rate: 300,
    credits: [[97000, 3000]],
    transfer: "SENT",
    bankAmount: 97000,
    bankStatus: "REJECTED",
    reason: "BENEFICIARY_DETAILS_MISMATCH",
  }),
  makeCase({
    id: "1047",
    merchant: "Cedar & Co.",
    priority: "High",
    time: "10:18",
    title: "Duplicate credit",
    order: "7618",
    message:
      "Our statement shows two credits for order #7618. We only sold one desk. Did you pay us twice?",
    gross: 64000,
    rate: 250,
    credits: [
      [62400, 1600],
      [62400, 1600],
    ],
    transfer: "SENT",
    bankAmount: 62400,
    bankStatus: "CREDITED",
  }),
  makeCase({
    id: "1046",
    merchant: "Forma Studio",
    priority: "Normal",
    time: "09:54",
    title: "Unexpected commission",
    order: "6302",
    message:
      "We agreed on 3% for order #6302. The sale was $800, but we only received $760. Where did the rest go?",
    gross: 80000,
    rate: 300,
    credits: [[76000, 4000]],
    transfer: "PAID",
    bankAmount: 76000,
    bankStatus: "CREDITED",
  }),
  makeCase({
    id: "1045",
    merchant: "Orbit Cycles",
    priority: "High",
    time: "09:21",
    title: "Conflicting records",
    order: "5139",
    message:
      "The dashboard says the payout for order #5139 was completed. Our bank says it was rejected. Which is right?",
    gross: 125000,
    rate: 200,
    credits: [[122500, 2500]],
    transfer: "PAID",
    bankAmount: 122500,
    bankStatus: "REJECTED",
    reason: "ACCOUNT_CLOSED",
  }),
];

// Control cases also appear in the evaluation. The expected answers live outside these records.
export const controls = [
  makeCase({
    id: "1044",
    merchant: "Harbour Books",
    priority: "Normal",
    time: "09:05",
    title: "Confirm receipt",
    order: "4411",
    message: "Did the payout for order #4411 reach our account?",
    gross: 30000,
    rate: 200,
    credits: [[29400, 600]],
    transfer: "PAID",
    bankAmount: 29400,
    bankStatus: "CREDITED",
  }),
  makeCase({
    id: "1043",
    merchant: "Vale Coffee",
    priority: "Normal",
    time: "08:52",
    title: "Unidentified order",
    order: "3240",
    reference: null,
    message: "Can you check my latest sale? I don't have the order number here.",
    gross: 12500,
    rate: 300,
    credits: [[12125, 375]],
    transfer: "PAID",
    bankAmount: 12125,
    bankStatus: "CREDITED",
  }),
  makeCase({
    id: "1042",
    merchant: "June Optics",
    priority: "Normal",
    time: "08:39",
    title: "Transfer in progress",
    order: "2565",
    message: "Order #2565 was paid this morning. Where is our deposit?",
    gross: 50000,
    rate: 100,
    credits: [[49500, 500]],
    transfer: "SENT",
    bankAmount: 49500,
    bankStatus: "PENDING",
  }),
  makeCase({
    id: "1041",
    merchant: "Elm Audio",
    priority: "High",
    time: "08:24",
    title: "Missing bank record",
    order: "1348",
    message: "The processor says order #1348 was paid. Can we close this ticket?",
    gross: 90000,
    rate: 300,
    credits: [[87300, 2700]],
    transfer: "PAID",
    bankStatus: null,
  }),
];

export const allCases = [...cases, ...controls];

export function readSource(item, name) {
  if (!Object.hasOwn(sources, name)) throw new Error("Unknown source");
  if (
    !item.ticket.order ||
    item.records.processor?.order !== item.ticket.order ||
    item.records.processor.merchantId !== item.ticket.merchantId
  )
    throw new Error("Order outside ticket scope");
  const row = item.records[name];
  if (
    row &&
    (row.merchantId !== item.ticket.merchantId || (name !== "agreement" && row.order !== item.ticket.order))
  )
    throw new Error("Source outside ticket scope");
  return structuredClone(row);
}

export const variants = {
  1048: [
    "Bank confirms credit",
    (item) => {
      Object.assign(item.records.bank, { status: "CREDITED", reason: null });
    },
  ],
  1047: [
    "Remove second posting",
    (item) => {
      item.records.ledger.lines.splice(3);
    },
  ],
  1046: [
    "Apply 5% agreement",
    (item) => {
      item.records.agreement.feeBps = 500;
    },
  ],
  1045: [
    "Processor corrects status",
    (item) => {
      item.records.processor.transfer = "SENT";
    },
  ],
  1043: [
    "Supply order #3240",
    (item) => {
      item.ticket.order = "3240";
    },
  ],
};

export function withChange(item, change) {
  const next = structuredClone(item);
  if (change === "variant") variants[item.ticket.id][1](next);
  if (change === "missing") next.records.bank = null;
  if (change === "split") {
    const [, net, fee] = next.records.ledger.lines;
    [net.amountSignedMinor, fee.amountSignedMinor] = [fee.amountSignedMinor, net.amountSignedMinor];
  }
  return next;
}
