// The assistant for every member of staff. The AI only works out what is being asked; every answer is read
// from that person's own records here, with the same rules as the rest of the app, so it can never show more
// than their role allows.
import { ask } from "./assistant.ts";
import { freeToSell } from "./catalog.ts";
import { commissionOwed, commissionSettings, paidAtOnce, rateKey } from "./commission.ts";
import type { Database } from "./db.ts";
import { ALL_STATES, FREE_FOR_SALES_REPS, QUALIFYING, rateFor } from "./delivery.ts";
import { ROLES, STATUSES, has, naira, seesPrices, today, type Status, type User } from "./rules.ts";
import { isMine, listOrders, nextFor } from "./workflow.ts";

export type HelperReply = { text: string; link?: string; links?: { label: string; href: string }[] };

const TOPICS = {
  place_order: "Open New order, fill in the customer, where it goes and what they want, then press Submit order. It goes to the marketing manager to accept.",
  outside_referrer: "Under \u201cWho brought this sale?\u201d choose \u201cSomeone new outside the company\u201d, then give their name and phone. They earn 0.5%, paid straight away.",
  pay_with_commission: "Open your order once the director has approved its list. Under \u201cPay with your commission\u201d press the button: it pays what is still owed from your commission.",
  commission_rules: "Marketers earn 1%, sales reps 0.5%, the marketing manager 1% and each director 5% of what they sell, not counting delivery. Other staff and people outside the company earn 0.5%, paid straight away. The rest can pay for orders during the year and is paid out from 23 December.",
  delivery_rules: `Delivery is charged per carton or bag by state. Loads under ${QUALIFYING.carton} cartons or ${QUALIFYING.bag} bags pay double. Pickup is free. A sales rep's orders are delivered free in ${FREE_FOR_SALES_REPS.join(" and ")}. Night or weekend delivery adds 25%, and each extra stop \u20a64,000.`,
  install_app: "On the Dashboard, press Download the staff app. On iPhone: in Safari tap Share, then Add to Home Screen.",
  alerts: "On the Dashboard or the Alerts page, press Turn on alerts and allow notifications. You can choose which alerts you get under Your account.",
  password: "Open Your account (your name at the top) and choose Change password.",
  order_steps: "An order goes: placed, accepted by the marketing manager, item list approved by the director, paid and confirmed by the accountant, invoice signed, goods loaded by the warehouse, waybill signed, then delivered or picked up.",
} as const;
type Topic = keyof typeof TOPICS;

type Understood = { do: string; words: string; topic: string };

const SYSTEM = `You help the staff of a frozen fish and stockfish trading company in Lagos use their work app. Work out what the person wants. Do not answer it yourself and do not invent figures.
do:
my_orders = how their orders are doing, or a list of their orders.
order_status = about one order; words = the order number (like ORD-00012) or the customer's name exactly as they wrote it.
waiting_on_me = what they need to do next, what is waiting for them.
my_commission = how much commission they have, have earned or have been paid.
stock = what is available to sell, how many cartons or bags are left; words = the product if they name one.
prices = what a product costs; words = the product if they name one.
delivery_fee = what delivery costs to a state; words = the state.
how_to = how to do something in the app or how a rule works; topic = the closest one.
other = anything else.
topics: ${Object.keys(TOPICS).join(", ")}, none.
Examples:
"where is my order for Mama Bisi" {"do":"order_status","words":"Mama Bisi","topic":"none"}
"how much commission do I have" {"do":"my_commission","words":"","topic":"none"}
"how many cartons of hake are left" {"do":"stock","words":"hake","topic":"none"}
"how do I add someone who is not staff" {"do":"how_to","words":"","topic":"outside_referrer"}
"delivery to Ibadan" {"do":"delivery_fee","words":"Oyo","topic":"none"}`;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["do", "words", "topic"],
  properties: {
    do: { type: "string", enum: ["my_orders", "order_status", "waiting_on_me", "my_commission", "stock", "prices", "delivery_fee", "how_to", "other"] },
    words: { type: "string", maxLength: 60 },
    topic: { type: "string", enum: [...Object.keys(TOPICS), "none"] },
  },
};

const step = (o: Record<string, unknown>) => {
  const next = nextFor(o);
  return `${STATUSES[o.status as Status]}${next ? `, waiting on the ${ROLES[next.role].toLowerCase()}` : ""}`;
};

export async function helperAnswer(database: Database, user: User, message: string): Promise<HelperReply> {
  return answerFor(database, user, message, await ask<Understood>(SYSTEM, message, SCHEMA, 80));
}

/** What was understood, answered from the person's own records. Kept apart so it can be checked without the AI. */
export async function answerFor(database: Database, user: User, message: string, u: Understood): Promise<HelperReply> {
  const words = u.words.trim();
  const q = database.query;
  switch (u.do) {
    case "my_orders": {
      const mine = (await listOrders(database, user)).filter((o) => o.submitted_by === user.id || o.attributed_to === user.id).slice(0, 5);
      if (!mine.length) return { text: "You have no orders yet.", link: "/staff/orders/new" };
      return {
        text: `Your latest ${mine.length === 1 ? "order" : `${mine.length} orders`}:`,
        links: mine.map((o) => ({ label: `${o.number} ${o.customer_name}: ${step(o)}`, href: `/staff/orders/${o.id}` })),
      };
    }
    case "order_status": {
      // The words must be the person's own, and only orders they may see are searched.
      if (words.length < 2 || !message.toLowerCase().includes(words.toLowerCase())) return { text: "Which order? Give the order number or the customer's name." };
      const found = (await listOrders(database, user, { q: words })).slice(0, 5);
      if (!found.length) return { text: `I found no order of yours for \u201c${words}\u201d.` };
      return { text: found.length === 1 ? "Here it is:" : "These match:", links: found.map((o) => ({ label: `${o.number} ${o.customer_name}: ${step(o)}`, href: `/staff/orders/${o.id}` })) };
    }
    case "waiting_on_me": {
      const mine = (await listOrders(database, user)).filter((o) => isMine(user, o));
      if (!mine.length) return { text: "Nothing is waiting on you right now." };
      return {
        text: `${mine.length === 1 ? "1 order needs" : `${mine.length} orders need`} you:`,
        links: mine.slice(0, 6).map((o) => ({ label: `${o.number} ${o.customer_name}: ${nextFor(o)?.task ?? step(o)}`, href: `/staff/orders/${o.id}` })),
      };
    }
    case "my_commission": {
      const settings = await commissionSettings(q);
      const key = rateKey(settings, user);
      const [me] = await commissionOwed(q, Number(today().slice(0, 4)), user.id);
      const rate = `You earn ${settings.rates[key]}% of what you sell${paidAtOnce(key) ? ", paid straight away" : ""}.`;
      if (!me) return { text: `${rate} You have no commission yet this year.`, link: "/staff/commission" };
      return {
        text: `${rate} This year you earned ${naira(me.accrued)}, were paid ${naira(me.paid)}, and have ${naira(Math.max(me.owed, 0))} left${
          paidAtOnce(key) ? "." : ". You can use it to pay for your orders; what is left is paid out from 23 December."}`,
        link: "/staff/commission",
      };
    }
    case "stock": {
      const free = await freeToSell(q);
      const names = Object.keys(free);
      if (!names.length) return { text: "Stock has not been counted yet. Ask the warehouse." };
      const units = new Map((await q("select lower(name) as name, unit from ops.products")).map((r) => [r.name as string, r.unit as string]));
      const pick = words ? names.filter((n) => n.includes(words.toLowerCase()) || words.toLowerCase().includes(n.split(" ")[0])) : names;
      const shown = pick.length ? pick : names;
      return {
        text: `Free to sell now: ${shown.map((n) => `${n.replace(/\b\w/g, (c) => c.toUpperCase())} ${Math.max(0, Math.floor(free[n]))} ${units.get(n) ?? ""}s`.trim()).join(", ")}.`,
      };
    }
    case "prices": {
      if (!seesPrices(user)) return { text: "Prices are set by the marketing manager and shown on the item list. Ask the marketing manager for a price." };
      const rows = await q("select name, unit, price_kobo from ops.products where active and deleted_at is null and price_kobo is not null order by name");
      const pick = words ? rows.filter((r) => String(r.name).toLowerCase().includes(words.toLowerCase())) : rows;
      return { text: (pick.length ? pick : rows).map((r) => `${r.name}: ${naira(Number(r.price_kobo))} per ${r.unit}`).join(". ") + ".", link: "/staff/products" };
    }
    case "delivery_fee": {
      const state = rateFor(words) ?? ALL_STATES.find((s) => s.capital.toLowerCase() === words.toLowerCase());
      if (!state) return { text: "Which state? For example: delivery to Oyo." };
      return {
        text: `Delivery to ${state.state}: ${naira(state.carton * 100)} a carton, ${naira(state.bag * 100)} a bag, for ${QUALIFYING.carton} cartons or ${QUALIFYING.bag} bags or more; smaller loads pay double.${
          FREE_FOR_SALES_REPS.includes(state.state) ? ` A sales rep's orders go there free.` : ""}`,
      };
    }
    case "how_to": {
      const topic = u.topic as Topic;
      if (topic in TOPICS) return { text: TOPICS[topic] };
      return { text: "I can help with orders, commission, stock, delivery and using the app. Try asking it another way." };
    }
    default:
      return {
        text: has(user, "accountant", "director")
          ? "I can tell you about orders, commission, stock and delivery. For the books, use the full assistant."
          : "I can tell you how your orders are doing, what is waiting on you, your commission, what stock is free to sell, delivery costs, and how to use the app. For example: \u201chow much commission do I have?\u201d",
      };
  }
}
