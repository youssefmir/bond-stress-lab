import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  archiveDates,
  fetchCurve,
  latestCompleteSnapshot,
  tenors,
} from "../scripts/fetch-curves.mjs";
import curvesHandler from "../api/curves.js";

const prefix = "YC.B.U2.EUR.4F.G_N_A.SV_C_YM.";
const csv = (rows) => ["KEY,TIME_PERIOD,OBS_VALUE", ...rows].join("\n");
const daily = (day, rate) =>
  tenors.map((year) => `${prefix}SR_${year}Y,${day},${rate}`);

test("selects the last common observation, supports negative and zero rates", () => {
  const rows = daily("2024-04-02", 0);
  rows[0] = `${prefix}SR_1Y,2024-04-02,-0.527`;
  rows.push(...daily("2024-04-03", 1).slice(1), `${prefix}SR_1Y,2024-04-03,`);
  const observed = latestCompleteSnapshot(csv(rows));
  assert.equal(observed.date, "2024-04-02");
  assert.deepEqual(observed.rates, [-0.527, 0, 0, 0, 0, 0]);
  assert.equal(
    new URL(observed.url).searchParams.get("endPeriod"),
    observed.date,
  );
  assert.throws(
    () => latestCompleteSnapshot(csv(rows), "2024-04-03"),
    /No complete/,
  );
});

test("rejects partial data, wrong series, conflicting records and upstream errors", async () => {
  const day = "2024-04-02";
  const rows = daily(day, 0);
  const unrelated = rows[0].replace("G_N_A", "G_N_C");
  assert.throws(
    () => latestCompleteSnapshot(csv([...rows.slice(1), unrelated])),
    /No complete/,
  );
  assert.throws(
    () => latestCompleteSnapshot(csv([...rows, `${prefix}SR_1Y,${day},1`])),
    /Conflicting/,
  );
  assert.throws(
    () => latestCompleteSnapshot("<html>upstream error</html>"),
    /header/,
  );
  await assert.rejects(
    fetchCurve(day, async () => new Response("", { status: 503 })),
    /503/,
  );
});

test("bundled archive preserves actual BCE observations and query provenance", async () => {
  const bundled = JSON.parse(
    await readFile(new URL("../public/data/curves.json", import.meta.url)),
  );
  assert.deepEqual(bundled.tenors, tenors);
  assert.deepEqual(
    bundled.snapshots.slice(0, 2).map(({ date }) => date),
    archiveDates,
  );
  assert.equal(bundled.source.compounding, "continuous");
  assert.ok(
    Math.abs(bundled.snapshots[0].rates[0] - -0.6921083122584712) < 1e-6,
  );
  assert.ok(
    Math.abs(bundled.snapshots[1].rates.at(-1) - 2.555313576346965) < 1e-6,
  );
  for (const { url, date, rates } of bundled.snapshots) {
    assert.equal(new URL(url).hostname, "data-api.ecb.europa.eu");
    assert.equal(new URL(url).searchParams.get("startPeriod"), date);
    assert.ok(rates.length === tenors.length && rates.every(Number.isFinite));
  }
});

test("HTTP refresh returns only complete current data, or reports the outage", async (t) => {
  const rows = daily("2024-04-02", 1);
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(csv(rows)),
  );
  const response = {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
    },
  };
  await curvesHandler({ method: "GET" }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.snapshots[0].date, "2024-04-02");
  fetchMock.mock.mockImplementation(
    async () => new Response("", { status: 503 }),
  );
  await curvesHandler({ method: "GET" }, response);
  assert.equal(response.statusCode, 502);
  assert.ok(response.body.error);
  assert.equal(response.headers["Cache-Control"], "no-store");
  await curvesHandler({ method: "POST" }, response);
  assert.equal(response.statusCode, 405);
});
