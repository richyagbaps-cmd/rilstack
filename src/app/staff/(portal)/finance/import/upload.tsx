"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { field } from "../../../forms.tsx";
import { pictureHistory, uploadHistory, type Uploaded } from "../../../import-actions.ts";
import { isPicture, readPictures } from "../../../read-picture.ts";
import { PhotoTips, Reading, Trouble, useReader } from "../bank/upload.tsx";

export function HistoryUpload() {
  const router = useRouter();
  const { busy, progress, error, run } = useReader();
  const go = (answer: Uploaded) => {
    if (answer.id) router.push(`/staff/finance/import/${answer.id}`);
    return answer.error;
  };
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async (tell) => {
      const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
      if (!files.length) return "Choose the document first.";
      const read = async () =>
        go(await pictureHistory(files.map((f) => f.name).join(", "), await readPictures(files, tell, String(form.get("password") ?? "") || undefined)));
      if (files.every(isPicture)) return read();
      if (files.length > 1) return "Choose one file at a time. Only pictures can go together.";
      tell("Reading the file");
      const answer = await uploadHistory(form);
      return answer.scan ? read() : go(answer);
    });
  };
  return (
    <form onSubmit={send} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          The document
          <input className={field} type="file" name="file" multiple accept=".xlsx,.xls,.csv,.txt,.pdf,image/*" />
          <span className="mt-1 block font-normal text-ink/75">Excel, CSV, PDF or pictures.</span>
        </label>
        <label className="text-sm font-medium">
          File password, if it has one
          <input className={field} type="password" name="password" autoComplete="off" />
        </label>
      </div>
      <Reading progress={progress} />
      <Trouble error={error} />
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={busy} className="btn bg-brand text-onbrand disabled:opacity-60">{busy ? "Reading…" : "Read it"}</button>
        <PhotoTips />
      </div>
    </form>
  );
}
