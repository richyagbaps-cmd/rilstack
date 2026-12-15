import { redirect } from "next/navigation";
import { requireUser } from "../../../../../lib/session.ts";
import { placeOrder } from "../../../actions.ts";
import { ActionForm, ItemsEditor } from "../../../forms.tsx";
import { CustomerFields } from "../../../order-forms.tsx";

export default async function NewOrder() {
  const user = await requireUser();
  if (user.role !== "field_marketer" && user.role !== "marketing_officer") redirect("/staff");
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">
        {user.role === "marketing_officer" ? "Place an order" : "New order request"}
      </h1>
      <p className="mb-6 mt-2 text-slate-600">It goes to the marketing manager to accept.</p>
      <ActionForm action={placeOrder} submit="Submit order">
        <CustomerFields />
        <ItemsEditor initial={[]} />
      </ActionForm>
    </div>
  );
}
