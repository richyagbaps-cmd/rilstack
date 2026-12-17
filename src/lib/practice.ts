// A made-up year of trading worked out from the business plan, for learning and for showing people.
// The plan itself is private: it is kept in the database and never in this code.

export type Plan = {
  year: number;
  /** Prices are raised by this much over the plan document, such as 0.3. */
  uplift: number;
  products: {
    name: string; unit: string; kg: number; origin: string; description: string;
    units: number; samples: number; shipments: 1 | 4; landed: number; document_price: number;
  }[];
  monthly: { name: string; amount: number }[];
  launch: { name: string; amount: number }[];
  depreciation: number;
  capital_allowance: number;
  tax: { income: number; levy: number };
};
export type PracticeRow = {
  day: string; kind: string; title: string; details: string; money_in: number; money_out: number; kilos: number;
};
export const KINDS: Record<string, string> = {
  sale: "Sales", shipment: "Shipments", cost: "Running costs", stock: "Stock checks", plant: "Plant and cold rooms",
};

export const newPrice = (plan: Plan, p: Plan["products"][number]) => Math.round(p.document_price * (1 + plan.uplift));
export const unitCost = (p: Plan["products"][number]) => Math.round(p.landed / (p.units - p.samples));

/** The plan's yearly figures at the new prices, in naira, if every unit is sold. */
export function planTotals(plan: Plan) {
  const each = plan.products.map((p) => {
    const sold = (p.units - p.samples) * p.shipments;
    const revenue = sold * newPrice(plan, p);
    const cost = p.landed * p.shipments;
    return { ...p, sold, revenue, cost, profit: revenue - cost, price: newPrice(plan, p) };
  });
  const add = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const [revenue, landed] = [add(each.map((p) => p.revenue)), add(each.map((p) => p.cost))];
  const monthly = add(plan.monthly.map((m) => m.amount));
  const profit = revenue - landed - monthly * 12;
  const funding = add(plan.launch.map((l) => l.amount));
  const taxable = Math.max(profit - plan.capital_allowance, 0);
  const tax = Math.round(taxable * plan.tax.income) + Math.round(Math.max(profit, 0) * plan.tax.levy);
  return {
    each, revenue, landed, monthly, profit, funding, tax,
    afterTax: profit - plan.depreciation - tax,
    payback: profit > 0 ? funding / (profit / 12) : null,
    tons: add(plan.products.map((p) => (p.units * p.kg * p.shipments) / 1000)),
  };
}

// The same plan always gives the same year.
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const plural = (n: number, unit: string) => `${n.toLocaleString("en-NG")} ${unit}${n === 1 ? "" : "s"}`;
const MONTHS = ["January", "April", "July", "October"];

/** One year, day by day. Everything that lands is sold by 31 December, so it adds up to the plan. */
export function practiceYear(plan: Plan): PracticeRow[] {
  const roll = dice(plan.year);
  const between = (a: number, b: number) => a + Math.floor(roll() * (b - a + 1));
  const log: PracticeRow[] = [];
  const at = (month: number, day: number) => new Date(Date.UTC(plan.year, month, day));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const put = (day: Date, kind: string, title: string, details = "", money: Partial<PracticeRow> = {}) =>
    log.push({ day: iso(day), kind, title, details, money_in: 0, money_out: 0, kilos: 0, ...money });

  type Lot = { p: Plan["products"][number]; left: number; from: Date; to: Date };
  const lots: Lot[] = [];
  for (let batch = 0; batch < 4; batch++) {
    const goods = plan.products.filter((p) => p.shipments === 4 || batch === 0);
    if (!goods.length) continue;
    const lands = at(batch * 3, 4);
    const names = goods.map((p) => p.name).join(", ");
    const paid = goods.reduce((sum, p) => sum + p.landed, 0);
    if (batch === 0) put(at(0, 1), "shipment", "Batch 1 brought forward", `Paid last December, one month before landing. ${names}.`, { money_out: paid });
    else put(at(batch * 3 - 1, 4), "shipment", `Paid for batch ${batch + 1}`, `${plural(goods.length, "container")}, due in ${MONTHS[batch]}. ${names}.`, { money_out: paid });
    for (const p of goods) {
      put(lands, "shipment", `${p.name} landed from ${p.origin}`, `${plural(p.units, p.unit)}, ${(p.units * p.kg) / 1000} tons, into the cold rooms.`);
      put(at(batch * 3, 5), "stock", `Samples of ${p.name} sent for testing`, `${plural(p.samples, p.unit)} taken. ${plural(p.units - p.samples, p.unit)} left to sell.`);
      lots.push({
        p, left: p.units - p.samples, from: at(batch * 3, 7),
        to: p.shipments === 4 && batch < 3 ? at(batch * 3 + 3, 3) : at(11, 31),
      });
    }
    put(at(batch * 3, 6), "stock", `Batch ${batch + 1} passed its tests`, "Released for sale.");
  }

  const closed = (d: Date) => d.getUTCDay() === 0;
  let sale = 0;
  for (let d = at(0, 1); d.getUTCFullYear() === plan.year; d = new Date(d.getTime() + 86_400_000)) {
    if (!closed(d)) {
      put(d, "plant", "Cold rooms checked", `Between -${between(18, 20)} and -${between(21, 23)} \u00b0C at 8am and 6pm.`);
      const orders = Array.from({ length: between(2, 5) }, () => new Map<Lot, number>());
      for (const lot of lots) {
        if (!lot.left || d < lot.from || d > lot.to) continue;
        let days = 0;
        for (let x = d; x <= lot.to; x = new Date(x.getTime() + 86_400_000)) if (!closed(x)) days++;
        let today = days <= 1 ? lot.left : Math.min(lot.left, Math.round((lot.left / days) * (0.4 + roll() * 1.2)));
        lot.left -= today;
        while (today > 0) {
          const some = Math.min(today, between(3, 25));
          const order = orders[between(0, orders.length - 1)];
          order.set(lot, (order.get(lot) ?? 0) + some);
          today -= some;
        }
      }
      for (const order of orders) {
        if (!order.size) continue;
        const items = [...order];
        put(d, "sale", `PRACTICE-${String(++sale).padStart(4, "0")}, practice customer ${between(1, 40)}`,
          `${items.map(([l, n]) => `${plural(n, l.p.unit)} ${l.p.name}`).join(", ")}. ${roll() < 0.65 ? "Delivered" : "Collected"}, paid by ${["transfer", "transfer", "POS", "cash"][between(0, 3)]}.`,
          {
            money_in: items.reduce((sum, [l, n]) => sum + n * newPrice(plan, l.p), 0),
            kilos: items.reduce((sum, [l, n]) => sum + n * l.p.kg, 0),
          });
      }
    }
    const last = new Date(Date.UTC(plan.year, d.getUTCMonth() + 1, 0)).getUTCDate();
    if (d.getUTCDate() === 28) {
      for (const m of plan.monthly) put(d, "cost", m.name, `For ${d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}.`, { money_out: m.amount });
    }
    if (d.getUTCDate() === 15) {
      put(d, "plant", ["Generator serviced", "Solar panels cleaned", "Cold room door seals checked", "Power cut, generator carried the load"][d.getUTCMonth() % 4]);
    }
    if (d.getUTCDate() === last) {
      const held = new Map<string, number>();
      for (const lot of lots) if (d >= lot.from) held.set(lot.p.name, (held.get(lot.p.name) ?? 0) + lot.left);
      put(d, "stock", "Month-end stock count",
        [...held].map(([name, n]) => `${name} ${plural(n, plan.products.find((p) => p.name === name)!.unit)}`).join(", ") + ".");
    }
  }
  return log.map((row, i) => [row, i] as const).sort((a, b) => a[0].day.localeCompare(b[0].day) || a[1] - b[1]).map(([row]) => row);
}
