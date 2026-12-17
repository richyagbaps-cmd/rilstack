/** A refusal the person can read and act on. Anything else is a bug. */
export class Refused extends Error {}
export function refuse(message: string): never {
  throw new Refused(message);
}

export type Input = Record<string, string>;

export function text(input: Input, key: string, label: string, max = 300) {
  const value = (input[key] ?? "").trim();
  if (!value) refuse(`${label} is required.`);
  if (value.length > max) refuse(`${label} is too long.`);
  return value;
}
export const optional = (input: Input, key: string, max = 1000) =>
  (input[key] ?? "").trim().slice(0, max);

export function isDate(value = "") {
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
export function date(input: Input, key: string, label: string) {
  const value = input[key] ?? "";
  return isDate(value) ? value : refuse(`Enter a valid ${label}.`);
}
