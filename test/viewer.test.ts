import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { profiledBots } from "../src/tables.ts";

const root = new URL("..", import.meta.url).pathname;

test("the shipped profiles cover 53 live bots", () => {
  assert.equal(profiledBots().length, 53);
});

test("the viewer plays a match from a fresh clone: live weights against profiled bots", () => {
  const out = execFileSync(process.execPath, ["viewer/server.ts", "--dry"], { cwd: root, encoding: "utf8", timeout: 60_000 });
  assert.match(out, /match 1 gen 180 /);
  assert.match(out, /\* Nijello +score \d+/);
  assert.equal(out.match(/score \d+/g)!.length, 6);
  assert.match(out, /auction: 68/);
});

test("a match can be exported as JSON, and its last step carries the final scores", () => {
  const out = execFileSync(process.execPath, ["viewer/server.ts", "--json"], { cwd: root, encoding: "utf8", timeout: 60_000, maxBuffer: 1 << 26 });
  const m = JSON.parse(out);
  assert.equal(m.players[m.spotlight].name, "Nijello");
  const end = m.events.at(-1);
  assert.equal(end.type, "end");
  assert.deepEqual(end.scores, end.state.scores);
});
