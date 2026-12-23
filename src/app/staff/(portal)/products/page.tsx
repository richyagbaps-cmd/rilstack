import { AVAILABILITY, listProducts, priceHistory, setsPrices, type Availability } from "../../../../lib/catalog.ts";
import { moreAction, uploadProductImage } from "../../more-actions.ts";
import { PictureUpload } from "../../uploads.tsx";
import { db } from "../../../../lib/db.ts";
import { covers, has, kiloPrice, naira, when } from "../../../../lib/rules.ts";
import { requireUser } from "../../../../lib/session.ts";
import { productAction } from "../../actions.ts";
import { ActionForm, field } from "../../forms.tsx";
import { Text } from "../../order-forms.tsx";
import { PdfLink, Top } from "../../pieces.tsx";
import { Empty } from "../../empty.tsx";

export default async function Products() {
  const user = await requireUser();
  const { query } = await db();
  const products = await listProducts(query, user);
  const histories = setsPrices(user) ? await Promise.all(products.map((p) => priceHistory(query, p.id))) : [];
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();
  const stock = has(user, "warehouse", "director");
  const listing = has(user, "director");
  const cost = covers(user, "accountant");
  const pricing = setsPrices(user);
  return (
    <div className="max-w-3xl space-y-10">
      <section>
        <Top title="Products"><PdfLink what="products" /></Top>
        {!products.length && <Empty className="mt-3">No products yet.</Empty>}
        <ul className={products.length ? "card-list mt-4" : ""}>
          {products.map((p, index) => (
            <li key={p.id} className="flex gap-4 py-4">
              {p.image_type ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/product-image/${p.id}`} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-pale object-cover" />
              ) : <span className="h-14 w-14 shrink-0 rounded-lg bg-pale" aria-hidden />}
              <div className="min-w-0 flex-1">
              <p>
                <span className="font-semibold">{p.name}</span>
                {p.sku && <span className="ml-2 rounded bg-pale px-1.5 py-0.5 font-mono text-xs">{p.sku}</span>}
                {p.unit && <span className="text-ink/75"> ({p.unit})</span>}
                <span className={`badge ml-3 ${p.availability === "in_stock" ? "bg-mint" : p.availability === "low" ? "bg-maize" : "bg-peach"}`}>
                  {AVAILABILITY[p.availability as Availability]}
                </span>
                {!p.active && <span className="ml-3 text-sm text-ink/75">No longer sold</span>}
                {p.stock !== null && p.low_at !== null && Number(p.stock) <= Number(p.low_at) && <span className="badge ml-3 bg-danger/20 text-danger">Below {Number(p.low_at)}</span>}
              </p>
              <p className="text-sm text-ink/75">
                {[
                  p.price_kobo && `sells at ${naira(Number(p.price_kobo))}`,
                  p.price_kobo && p.unit_kg && p.unit !== "kg" && `${naira(kiloPrice(Number(p.price_kobo), Number(p.unit_kg)))} per kg`,
                  p.stock !== null && `${Number(p.stock).toLocaleString("en-NG", { maximumFractionDigits: 3 })} ${p.unit} in the store`,
                  p.stock === null && p.internal_quantity && `${p.internal_quantity} in the store`,
                  p.cost_kobo && `costs us ${naira(Number(p.cost_kobo))}`,
                  p.category,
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
                        {stock && <Text label="Product code (SKU)" name="sku" value={p.sku ?? ""} hint="Such as FISH-MAC-20. Ready for barcodes." />}
                        {stock && <Text label="Warn when stock falls to" name="low_at" value={p.low_at !== null ? String(Number(p.low_at)) : ""} hint={`In ${p.unit || "units"}. The warehouse and director are alerted.`} />}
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
                        {listing && (
                          <label className="block text-sm font-medium">
                            Category
                            <input className={field} name="category" defaultValue={p.category} list="categories" />
                            <span className="mt-1 block font-normal text-ink/75">Such as Frozen fish. Reports add up by category.</span>
                          </label>
                        )}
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
                          <label className="flex items-center gap-2">
                            <input type="checkbox" name="vat" defaultChecked={p.vat} /> VAT applies
                          </label>
                        </div>
                      )}
                    </ActionForm>
                    {(stock || pricing) && (
                      <div className="mt-5 border-t border-line pt-4">
                        <p className="mb-2 text-sm font-medium">Picture for the website</p>
                        <PictureUpload action={uploadProductImage} productId={p.id} has={!!p.image_type} />
                      </div>
                    )}
                    {histories[index]?.length > 0 && (
                      <div className="mt-5 border-t border-line pt-4 text-sm">
                        <p className="font-medium">Price changes</p>
                        <ul className="mt-2 space-y-1 text-ink/80">
                          {histories[index].map((h, i) => (
                            <li key={i}>{h.old_kobo ? naira(Number(h.old_kobo)) : "No price"} to {h.new_kobo ? naira(Number(h.new_kobo)) : "no price"}, by {h.who}, {when(h.changed_at)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {listing && (
                      <div className="mt-5 border-t border-line pt-4">
                        <ActionForm action={moreAction} hidden={{ what: "bin_product", product_id: p.id, done: "Moved to the recycle bin." }} submit="Move to the recycle bin" tone="plain" />
                      </div>
                    )}
                  </div>
                </details>
              )}
              </div>
            </li>
          ))}
        </ul>
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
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
