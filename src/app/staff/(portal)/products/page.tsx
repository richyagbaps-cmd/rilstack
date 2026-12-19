import { AVAILABILITY, listProducts, setsPrices, type Availability } from "../../../../lib/catalog.ts";
import { db } from "../../../../lib/db.ts";
import { covers, has, kiloPrice, naira } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { Sticker, characterFor } from "../../../stickers.tsx";
import { productAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";
import { PdfLink, Top } from "../../pieces.tsx";

export default async function Products() {
  const user = await requireUser();
  const products = await listProducts((await db()).query, user);
  const stock = has(user, "warehouse", "director");
  const listing = has(user, "director");
  const cost = covers(user, "accountant");
  const pricing = setsPrices(user);
  return (
    <div className="max-w-3xl space-y-10">
      <section>
        <Top title="Products"><PdfLink what="products" /></Top>
        {!products.length && <p className="mt-3 text-ink/75">No products yet.</p>}
        <ul className={products.length ? "card-list mt-4" : ""}>
          {products.map((p) => (
            <li key={p.id} className="flex gap-4 py-4">
              <span className="w-16 shrink-0"><Sticker name={characterFor(p.name)} /></span>
              <div className="min-w-0 flex-1">
              <p>
                <span className="font-semibold">{p.name}</span>
                {p.unit && <span className="text-ink/75"> ({p.unit})</span>}
                <span className={`ml-3 inline-block rounded-full px-3 py-0.5 text-sm font-bold ${p.availability === "in_stock" ? "bg-mint" : p.availability === "low" ? "bg-maize" : "bg-peach"}`}>
                  {AVAILABILITY[p.availability as Availability]}
                </span>
                {!p.active && <span className="ml-3 text-sm text-ink/75">No longer sold</span>}
              </p>
              <p className="text-sm text-ink/75">
                {[
                  p.price_kobo && `sells at ${naira(Number(p.price_kobo))}`,
                  p.price_kobo && p.unit_kg && p.unit !== "kg" && `${naira(kiloPrice(Number(p.price_kobo), Number(p.unit_kg)))} per kg`,
                  p.internal_quantity && `${p.internal_quantity} in the store`,
                  p.cost_kobo && `costs us ${naira(Number(p.cost_kobo))}`,
                  listing && (p.public_visible ? "on the website" : "not on the website"),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {(stock || cost || pricing) && (
                <details className="mt-2">
                  <summary className="more">Change</summary>
                  <div className="mt-3">
                    <ActionForm key={JSON.stringify(p)} action={productAction} hidden={{ product_id: p.id }} submit="Save">
                      <div className="grid gap-4 sm:grid-cols-2">
                        {stock && (
                          <label className="block text-sm font-medium">
                            Availability
                            <select className={field} name="availability" defaultValue={p.availability}>
                              {Object.entries(AVAILABILITY).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        {stock && (
                          <Text label="Quantity in the store (optional)" name="internal_quantity" value={p.internal_quantity} hint="Never shown to customers." />
                        )}
                        {listing && <Text label="Unit" name="unit" value={p.unit} hint="One of them, such as carton or bag." />}
                        {pricing && (
                          <Text
                            label={`Selling price for one ${p.unit || "unit"} (₦)`}
                            name="price"
                            value={p.price_kobo ? (Number(p.price_kobo) / 100).toFixed(2) : ""}
                            hint="The one price, on the website and on orders. Empty means ask for the price."
                          />
                        )}
                        {pricing && (
                          <Text
                            label={`Kilos in one ${p.unit || "unit"} (optional)`}
                            name="unit_kg"
                            value={p.unit_kg ? String(Number(p.unit_kg)) : ""}
                            hint="Lets customers see a price per kg and buy by the kilo."
                          />
                        )}
                        {listing && <Text label="Type (optional)" name="category" value={p.category} hint="Such as frozen fish. Reports can add up by type." />}
                        {listing && <Text label="Description for the website" name="description" value={p.description} />}
                        {cost && (
                          <Text
                            label={`Cost to us for one ${p.unit || "unit"} (₦)`}
                            name="cost"
                            value={p.cost_kobo ? (Number(p.cost_kobo) / 100).toFixed(2) : ""}
                            hint="Used to work out profit when goods leave."
                          />
                        )}
                      </div>
                      {listing && (
                        <div className="flex flex-wrap gap-6 text-sm">
                          <label className="flex items-center gap-2">
                            <input type="checkbox" name="public_visible" defaultChecked={p.public_visible} /> Show on the website
                          </label>
                          <label className="flex items-center gap-2">
                            <input type="checkbox" name="active" defaultChecked={p.active} /> We still sell this
                          </label>
                        </div>
                      )}
                    </ActionForm>
                  </div>
                </details>
              )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {stock && (
        <section id="add" className="card scroll-mt-6">
          <h2 className="mb-4 heading">Add a product</h2>
          <ActionForm key={products.length} action={productAction} submit="Add product">
            <div className="grid gap-4 sm:grid-cols-2">
              <Text label="Name" name="name" />
              <Text label="Unit" name="unit" hint="One of them, such as carton or bag." />
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
