// Delivery rates, in naira, per carton and per bag. Shared by the website's quote list and the staff item list.

export const LAGOS = { state: "Lagos", capital: "Anywhere in Lagos", carton: 2000, bag: 5000 } as const;

export const STATES: { state: string; capital: string; carton: number; bag: number }[] = [
  ["Ogun", "Abeokuta", 800, 1900], ["Oyo", "Ibadan", 1200, 2900], ["Osun", "Osogbo", 1900, 4800],
  ["Ekiti", "Ado-Ekiti", 2600, 6400], ["Ondo", "Akure", 2800, 6900], ["Kwara", "Ilorin", 2400, 5900],
  ["Edo", "Benin City", 2600, 6600], ["Delta", "Asaba", 3400, 8200], ["Bayelsa", "Yenagoa", 4000, 9600],
  ["Rivers", "Port Harcourt", 4200, 10100], ["Akwa Ibom", "Uyo", 4400, 10600], ["Cross River", "Calabar", 4800, 11500],
  ["Anambra", "Awka", 3800, 9100], ["Imo", "Owerri", 4000, 9600], ["Enugu", "Enugu", 4100, 9800],
  ["Abia", "Umuahia", 3900, 9400], ["Ebonyi", "Abakaliki", 4500, 10800], ["Kogi", "Lokoja", 3200, 8000],
  ["Niger", "Minna", 3800, 9100], ["FCT", "Abuja", 4500, 10800], ["Benue", "Makurdi", 4600, 11000],
  ["Nasarawa", "Lafia", 4800, 11500], ["Plateau", "Jos", 4700, 11300], ["Kaduna", "Kaduna", 5000, 12000],
  ["Kano", "Kano", 5500, 13200], ["Katsina", "Katsina", 5200, 12500], ["Sokoto", "Sokoto", 5100, 12200],
  ["Zamfara", "Gusau", 4900, 11800], ["Kebbi", "Birnin Kebbi", 4800, 11500], ["Jigawa", "Dutse", 5300, 12700],
  ["Bauchi", "Bauchi", 5500, 13200], ["Gombe", "Gombe", 5800, 13900], ["Adamawa", "Yola", 5100, 12200],
  ["Taraba", "Jalingo", 5400, 13000], ["Borno", "Maiduguri", 6000, 14400], ["Yobe", "Damaturu", 5600, 13400],
].map(([state, capital, carton, bag]) => ({ state: state as string, capital: capital as string, carton: carton as number, bag: bag as number }));

export const ALL_STATES = [LAGOS, ...STATES];
export const rateFor = (state: string) => ALL_STATES.find((s) => s.state.toLowerCase() === state.trim().toLowerCase()) ?? null;

/** Loads at or above these get the table rate; smaller loads pay double. */
export const QUALIFYING = { carton: 30, bag: 20 } as const;
export const EXTRAS = { waitingFreeHours: 1, waitingPerHour: 4500, failedShare: 0.5, nightWeekend: 0.25, extraStop: 4000 } as const;

/** Orders brought by a sales rep are delivered free in these states. */
export const FREE_FOR_SALES_REPS = ["Lagos", "Ogun"];
export const freeForSalesRep = (state: string) => FREE_FOR_SALES_REPS.includes(rateFor(state)?.state ?? "");

export type Load = { cartons: number; bags: number };
export type DeliveryQuote = { label: string; amount: number; doubled: boolean };

/**
 * The delivery fee in kobo. Pickup is free. A load of 30 cartons or 20 bags or more qualifies for the table rate;
 * anything smaller pays twice the rate. Night or weekend adds 25%; each extra stop adds ₦4,000.
 */
export function deliveryFee(
  where: { pickup: boolean; state: string },
  load: Load,
  extra: { nightWeekend?: boolean; stops?: number; salesRep?: boolean } = {},
): DeliveryQuote | { error: string } {
  if (where.pickup) return { label: "Pickup", amount: 0, doubled: false };
  const rate = rateFor(where.state);
  if (!rate) return { error: "Choose the state for delivery." };
  if (extra.salesRep && freeForSalesRep(rate.state)) return { label: `Delivery to ${rate.state}, free on a sales rep's order`, amount: 0, doubled: false };
  const cartons = Math.ceil(load.cartons), bags = Math.ceil(load.bags);
  if (!cartons && !bags) return { label: `Delivery to ${rate.state}`, amount: 0, doubled: false };
  const doubled = cartons < QUALIFYING.carton && bags < QUALIFYING.bag;
  let naira = (cartons * rate.carton + bags * rate.bag) * (doubled ? 2 : 1);
  if (extra.nightWeekend) naira = Math.round(naira * (1 + EXTRAS.nightWeekend));
  const stops = Math.max(0, Math.floor(extra.stops ?? 0));
  naira += stops * EXTRAS.extraStop;
  const parts = [
    `Delivery to ${rate.state === "Lagos" ? "Lagos" : `${rate.state} (${rate.capital})`}`,
    [cartons && `${cartons} carton${cartons === 1 ? "" : "s"}`, bags && `${bags} bag${bags === 1 ? "" : "s"}`].filter(Boolean).join(", "),
    doubled && "small load, double rate",
    extra.nightWeekend && "night or weekend +25%",
    stops > 0 && `${stops} extra stop${stops === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return { label: parts.join(" · "), amount: naira * 100, doubled };
}

/**
 * Cartons and bags in a list. Kilos are turned into part of the product's carton or bag and rounded up.
 * `units` maps a lower-case product name to its selling unit and kilos per unit.
 */
export function loadOf(items: { product: string; quantity: string; unit?: string }[], units: Map<string, { unit: string; kg: number | null }>): Load {
  const load = { cartons: 0, bags: 0 };
  for (const item of items) {
    const product = units.get(item.product.trim().toLowerCase());
    const q = Number(item.quantity) || 0;
    const sold = (item.unit || product?.unit || "").toLowerCase();
    const base = (product?.unit || sold).toLowerCase();
    const count = sold === "kg" && product?.kg ? q / product.kg : q;
    if (/bag/.test(base)) load.bags += count;
    else if (/carton/.test(base)) load.cartons += count;
  }
  return { cartons: Math.ceil(load.cartons - 1e-9), bags: Math.ceil(load.bags - 1e-9) };
}
