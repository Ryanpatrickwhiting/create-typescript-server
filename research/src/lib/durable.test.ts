import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { acquireLock, dailyLogName, expiredLogs, releaseLock } from "./durable.js";

const tmp = () => mkdtempSync(path.join(os.tmpdir(), "durable-test-"));

test("lock: first holder wins, live holder blocks, stale lock is replaced", () => {
  const lock = path.join(tmp(), "x.lock");
  const alive = (pid: number) => pid === 111;
  assert.equal(acquireLock(lock, 111, alive), true);
  assert.equal(readFileSync(lock, "utf8"), "111");
  assert.equal(acquireLock(lock, 222, alive), false, "111 is alive, so 222 must not get the lock");
  assert.equal(readFileSync(lock, "utf8"), "111");
  // 111 dies without releasing
  assert.equal(acquireLock(lock, 222, () => false), true);
  assert.equal(readFileSync(lock, "utf8"), "222");
});

test("lock: release only removes our own lock; garbage lock is treated as stale", () => {
  const lock = path.join(tmp(), "y.lock");
  assert.equal(acquireLock(lock, 5, () => true), true);
  releaseLock(lock, 6);
  assert.equal(existsSync(lock), true);
  releaseLock(lock, 5);
  assert.equal(existsSync(lock), false);
  writeFileSync(lock, "not-a-pid");
  assert.equal(acquireLock(lock, 7, () => true), true);
});

test("daily log names use the UTC date and old ones expire", () => {
  assert.equal(dailyLogName("collector", Date.UTC(2026, 11, 3, 23, 59, 59)), "collector-2026-12-03.log");
  assert.equal(dailyLogName("collector", Date.UTC(2026, 11, 4, 0, 0, 0)), "collector-2026-12-04.log");
  const names = ["collector-2026-11-01.log", "collector-2026-11-03.log", "collector-2026-12-03.log", "other-2026-01-01.log", "collector.log"];
  assert.deepEqual(expiredLogs(names, "collector", 30, Date.UTC(2026, 11, 3, 12)), ["collector-2026-11-01.log"]);
});
