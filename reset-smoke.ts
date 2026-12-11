import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const host = process.env.APP_URL || "http://127.0.0.1:3000";
const directory = process.env.DATA_DIR || ".data";
const email = randomUUID() + "@example.test";
const original = "old-example-password";
const replacement = "new-example-password";

async function request(route: string, status: number, payload?: object | FormData, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (payload && !(payload instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(host + "/api/" + route, {
    method: payload ? "POST" : "GET",
    headers,
    body: payload instanceof FormData ? payload : payload ? JSON.stringify(payload) : undefined,
  });
  const raw = await response.text();
  assert.equal(response.status, status, raw);
  return { body: JSON.parse(raw), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
const login = (password: string, status: number) => request("account/login", status, { email, password });
const outbox = (address: string) => path.join(directory, "reset-outbox",
  createHash("sha256").update(address).digest("hex") + ".json");

async function main() {
  const first = await request("account/signup", 200, { email, password: original });
  const second = await login(original, 200);
  assert.ok(first.cookie && second.cookie);
  const upload = new FormData();
  upload.set("file", new Blob(["This private file survives account recovery."]), "private.txt");
  const file = await request("documents", 201, upload, first.cookie);
  const unknown = randomUUID() + "@example.test";
  const missing = await request("password/request", 202, { email: unknown });
  const known = await request("password/request", 202, { email });
  assert.deepEqual(known.body, missing.body);
  assert.equal(typeof known.body.message, "string");

  let link = "";
  for (let attempt = 0; attempt < 30 && !link; attempt++) {
    try { link = JSON.parse(await readFile(outbox(email), "utf8")).link; }
    catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert.ok(link, "Run against a server with RESET_TEST_OUTBOX=1 and matching DATA_DIR.");
  await assert.rejects(readFile(outbox(unknown), "utf8"), { code: "ENOENT" });
  const token = new URLSearchParams(new URL(link).hash.slice(1)).get("reset");
  assert.match(token ?? "", /^[a-f0-9]{64}$/);
  await request("password/reset", 400, { token: "0".repeat(64), password: replacement });
  await request("password/reset", 400, { token, password: "short" });
  await request("password/reset", 200, { token, password: replacement });
  await request("password/reset", 400, { token, password: original });
  await request("me", 401, undefined, first.cookie);
  await request("me", 401, undefined, second.cookie);
  await login(original, 401);
  const current = await login(replacement, 200);
  const library = await request("documents", 200, undefined, current.cookie);
  assert.equal(library.body[0].id, file.body.id);
  console.log("Passed: reset request parity, single-use token, session revocation, new login and document retention.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
