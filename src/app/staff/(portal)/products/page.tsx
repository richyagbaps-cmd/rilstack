import { AVAILABILITY, listProducts, type Availability } from "../../../../lib/catalog.ts";
import { db } from "../../../../lib/db.ts";
import { has, naira } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { productAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";

export default async function Products() {
  const user = await requireUser();
  const products = await listProducts((await db()).query, user);
  const stock = has(user, "warehouse", "director");
  const listing = has(user, "director");
  const cost = has(user, "accountant");
  return (
    <div className="max-w-3xl space-y-10">
      <section>
        <h1 className="font-slab text-2xl font-bold">Products</h1>
        {!products.length && <p className="mt-3 text-slate-600">No products yet.</p>}
        <ul className="mt-4 divide-y divide-slate-200">
          {products.map((p) => (
            <li key={p.id} className="py-4">
              <p>
                <span className="font-semibold">{p.name}</span>
                {p.unit && <span className="text-slate-600"> ({p.unit})</span>}
                <span className={`ml-3 text-sm font-medium ${p.availability === "in_stock" ? "text-green-800" : p.availability === "low" ? "text-amber-900" : "text-red-800"}`}>
                  {AVAILABILITY[p.availability as Availability]}
                </span>
                {!p.active && <span className="ml-3 text-sm text-slate-600">No longer sold</span>}
              </p>
              <p className="text-sm text-slate-600">
                {[
                  p.internal_quantity && `${p.internal_quantity} in the store`,
                  p.cost_kobo && `costs us ${naira(Number(p.cost_kobo))}`,
                  listing && (p.public_visible ? "on the website" : "not on the website"),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {(stock || cost) && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm underline">Change</summary>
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
                        {listing && <Text label="Unit" name="unit" value={p.unit} hint="Such as bags or cartons." />}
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
            </li>
          ))}
        </ul>
      </section>
      {stock && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Add a product</h2>
          <ActionForm key={products.length} action={productAction} submit="Add product">
            <div className="grid gap-4 sm:grid-cols-2">
              <Text label="Name" name="name" />
              <Text label="Unit" name="unit" hint="Such as bags or cartons." />
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
