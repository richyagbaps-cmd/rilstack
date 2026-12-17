import assert from "node:assert/strict";
import { before, test } from "node:test";
import { checkCode, codeAt, currentStep, enrol, newSetup } from "../src/lib/codes.ts";
import { openLocal, type Database } from "../src/lib/db.ts";
import { countFailure, isThrottled, record } from "../src/lib/guard.ts";
import { checkPassword, hashPassword, passwordProblem } from "../src/lib/passwords.ts";

let database: Database;
let hash: string;
const PASSWORD = "correct horse battery";
before(async () => {
  database = await openLocal();
  hash = await hashPassword(PASSWORD);
});

let n = 0;
async function person() {
  const email = `p${++n}@test.local`;
  const [user] = await database.query(
    "insert into ops.users (name, email, password_hash, role) values ('P',$1,$2,'director') returning id",
    [email, hash],
  );
  return { email, id: user.id as string };
}
async function enrolled() {
  const user = await person();
  const setup = newSetup();
  assert.equal(await enrol(database, user.id, setup, codeAt(setup.secret, currentStep() - 1)), null);
  return { ...user, setup };
}
const wrongCode = (secret: string) => {
  const near = [-2, -1, 0, 1, 2].map((d) => codeAt(secret, currentStep() + d));
  return ["000000", "111111", "222222", "333333", "444444", "555555"].find((c) => !near.includes(c))!;
};

test("codes match the published standard", () => {
  // RFC 6238 appendix B, last six digits; the key is "12345678901234567890".
  const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(codeAt(key, Math.floor(59 / 30)), "287082");
  assert.equal(codeAt(key, Math.floor(1111111109 / 30)), "081804");
  assert.equal(codeAt(key, Math.floor(20000000000 / 30)), "353130");
});

test("a code works once, and cannot be set up over an existing one", async () => {
  const { id, setup } = await enrolled();
  const code = codeAt(setup.secret, currentStep());
  assert.equal(await checkCode(database, id, code), null);
  assert.match((await checkCode(database, id, code))!.error, /already been used/);
  const other = newSetup();
  assert.match((await enrol(database, id, other, codeAt(other.secret, currentStep())))!.error, /already set up/);
});

test("a recovery code works once, however it is typed", async () => {
  const { id, setup } = await enrolled();
  assert.equal(await checkCode(database, id, setup.recovery[0].toLowerCase().replaceAll("-", " ")), null);
  assert.ok(await checkCode(database, id, setup.recovery[0]));
  assert.equal(await checkCode(database, id, setup.recovery[1]), null);
});

test("without a phone set up, no code is accepted", async () => {
  const { id } = await person();
  for (const code of ["", "000000"]) assert.ok(await checkCode(database, id, code));
});

test("knowing the password does not give unlimited guesses at the code", async () => {
  const { id, email, setup } = await enrolled();
  for (let i = 0; i < 5; i++) {
    assert.ok((await checkPassword(database, email, PASSWORD, { more: true })).ok);
    assert.match((await checkCode(database, id, wrongCode(setup.secret)))!.error, /wrong/);
  }
  const again = await checkPassword(database, email, PASSWORD, { more: true });
  assert.ok(!again.ok && /Too many/.test(again.error));
  assert.match((await checkCode(database, id, setup.recovery[0]))!.error, /Too many/);
});

test("guesses sent all at once are still limited to five", async () => {
  const { email } = await person();
  const results = await Promise.all(
    Array.from({ length: 20 }, () => checkPassword(database, email, "wrong")),
  );
  assert.equal(results.filter((r) => !r.ok && /Wrong/.test(r.error)).length, 5);
});

test("a lock ends after 15 minutes and the count starts again", async () => {
  const { id, email } = await person();
  for (let i = 0; i < 5; i++) await checkPassword(database, email, "wrong");
  await database.query("update ops.users set locked_until = now() - interval '1 second' where id = $1", [id]);
  assert.ok(!(await checkPassword(database, email, "wrong")).ok);
  assert.ok((await checkPassword(database, email, PASSWORD)).ok);
});

test("one connection is blocked after 30 failures", async () => {
  for (let i = 0; i < 29; i++) await countFailure(database, "1.2.3.4");
  assert.equal(await isThrottled(database, "1.2.3.4"), false);
  await countFailure(database, "1.2.3.4");
  assert.equal(await isThrottled(database, "1.2.3.4"), true);
  assert.equal(await isThrottled(database, "5.6.7.8"), false);
});

test("weak passwords are refused", () => {
  for (const bad of ["short", "aaaaaaaaaaaaaaa", "Password12345!", "adaobi-trading-9"]) {
    assert.ok(passwordProblem(bad, ["Adaobi Eze", "ada@x.com"]), bad);
  }
  assert.equal(passwordProblem("lantern river copper mango", ["Adaobi Eze"]), null);
});

test("the security log cannot be rewritten", async () => {
  await record(database, "Logged in.", "1.2.3.4");
  await assert.rejects(database.query("delete from ops.security_log"), /cannot be/);
  await assert.rejects(database.query("update ops.security_log set event = 'x'"), /cannot be/);
});
