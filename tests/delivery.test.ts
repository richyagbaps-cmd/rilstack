import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryFee, loadOf } from "../src/lib/delivery.ts";

const fee = (r: ReturnType<typeof deliveryFee>) => ("error" in r ? r.error : r.amount / 100);

test("the worked examples from the rate sheet", () => {
  assert.equal(fee(deliveryFee({ pickup: false, state: "Lagos" }, { cartons: 15, bags: 0 })), 60_000);
  assert.equal(fee(deliveryFee({ pickup: false, state: "Borno" }, { cartons: 0, bags: 10 })), 288_000);
});

test("qualifying loads pay the table rate; pickup is free", () => {
  assert.equal(fee(deliveryFee({ pickup: false, state: "Lagos" }, { cartons: 30, bags: 0 })), 60_000);
  assert.equal(fee(deliveryFee({ pickup: false, state: "Ogun" }, { cartons: 0, bags: 20 })), 38_000);
  assert.equal(fee(deliveryFee({ pickup: true, state: "" }, { cartons: 3, bags: 0 })), 0);
});

test("night or weekend and extra stops", () => {
  assert.equal(fee(deliveryFee({ pickup: false, state: "Lagos" }, { cartons: 40, bags: 0 }, { nightWeekend: true, stops: 2 })), 108_000);
  assert.equal(fee(deliveryFee({ pickup: false, state: "Mars" }, { cartons: 1, bags: 0 })), "Choose the state for delivery.");
});

test("kilos count as part of a carton, rounded up", () => {
  const units = new Map([["hake", { unit: "carton", kg: 10 }], ["stockfish", { unit: "bag", kg: 25 }]]);
  assert.deepEqual(loadOf([{ product: "Hake", quantity: "25", unit: "kg" }, { product: "Stockfish", quantity: "2", unit: "bag" }], units), { cartons: 3, bags: 2 });
});

test("a sales rep's orders go free to Lagos and Ogun, and nowhere else", () => {
  const load = { cartons: 10, bags: 0 };
  for (const state of ["Lagos", "Ogun"]) {
    const fee = deliveryFee({ pickup: false, state }, load, { salesRep: true });
    assert.ok(!("error" in fee) && fee.amount === 0 && /free on a sales rep's order/.test(fee.label));
  }
  const oyo = deliveryFee({ pickup: false, state: "Oyo" }, load, { salesRep: true });
  assert.ok(!("error" in oyo) && oyo.amount === 10 * 1200 * 2 * 100);
  const others = deliveryFee({ pickup: false, state: "Lagos" }, load);
  assert.ok(!("error" in others) && others.amount === 10 * 2000 * 2 * 100);
});
