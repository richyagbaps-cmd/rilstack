import { redirect } from "next/navigation";
import { productChoices } from "../../../../../lib/catalog.ts";
import { db } from "../../../../../lib/db.ts";
import { sellers } from "../../../../../lib/people.ts";
import { has } from "../../../../../lib/rules.ts";
import { requireUser } from "../../../../../lib/session.ts";
import { placeOrder } from "../../../actions.ts";
import { ActionForm, ItemsEditor } from "../../../forms.tsx";
import { CustomerFields } from "../../../order-forms.tsx";
import { SellerSelect } from "../../../pieces.tsx";

export default async function NewOrder() {
  const user = await requireUser();
  if (!has(user, "field_marketer", "marketing_officer", "marketing_manager", "director")) redirect("/staff");
  const { query } = await db();
  const choices = await productChoices(query);
  return (
    <div className="max-w-3xl">
      <h1 className="title">
        {user.role === "field_marketer" ? "New order request" : "Place an order"}
      </h1>
      <p className="mb-6 mt-2 text-ink/75">It goes to the marketing manager to accept.</p>
      <div className="card">
      <ActionForm action={placeOrder} submit="Submit order">
        <CustomerFields />
        <SellerSelect people={await sellers(query)} value={user.id} hint="You, unless you are typing it for someone else." />
        <ItemsEditor initial={[]} choices={choices} />
      </ActionForm>
      </div>
    </div>
  );
}
