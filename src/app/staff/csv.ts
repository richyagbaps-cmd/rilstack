// A leading = + - or @ would run as a formula when the file is opened in Excel.
const cell = (value: string | number) =>
  typeof value === "number"
    ? (value / 100).toFixed(2)
    : `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

/** A file for Excel. Numbers are kobo and come out as naira. */
export const csv = (filename: string, rows: (string | number)[][]) =>
  new Response(`\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
      "Cache-Control": "no-store",
    },
  });
