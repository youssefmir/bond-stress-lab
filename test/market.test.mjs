import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { mergeBook, queryUrl } from "../public/market.mjs";

const original = JSON.parse(
  await readFile(new URL("../public/data/curves.json", import.meta.url)),
);
const incoming = () => ({
  ...structuredClone(original),
  snapshots: [structuredClone(original.snapshots[1])],
});

test("refresh replaces a revised date, preserves archives, and produces an independent sorted result", () => {
  const book = incoming();
  book.snapshots[0].rates[0] = 1.23;
  const added = {
    ...book.snapshots[0],
    date: "2023-06-01",
    url: queryUrl("2023-06-01"),
  };
  book.snapshots.unshift(added);
  const merged = mergeBook(original, book);
  assert.deepEqual(
    merged.snapshots.map(({ date }) => date),
    [...original.snapshots.map((s) => s.date), added.date].sort(),
  );
  assert.equal(merged.snapshots[1].rates[0], 1.23);
  assert.notEqual(original.snapshots[1].rates[0], 1.23);
  assert.deepEqual(merged, mergeBook(merged, book));
  book.snapshots[0].rates[0] = 99;
  assert.equal(merged.snapshots[1].rates[0], 1.23);
});

test("refuses mismatched series, currency units, malformed observations or dubious source links atomically", () => {
  for (const change of [
    (b) => {
      b.tenors.reverse();
    },
    (b) => {
      b.source.unit = "basis_points";
    },
    (b) => {
      b.source.compounding = "annual";
    },
    (b) => {
      b.source.url = "https://example.org";
    },
    (b) => {
      b.snapshots = [];
    },
    (b) => {
      b.snapshots.push(b.snapshots[0]);
    },
    (b) => {
      b.snapshots[0].rates.pop();
    },
    (b) => {
      b.snapshots[0].rates[1] = null;
    },
    (b) => {
      b.snapshots[0].rates[0] = 99;
    },
    (b) => {
      b.snapshots[0].rates[0] = "-0.3";
    },
    (b) => {
      b.snapshots[0].date = "2022-02-30";
      b.snapshots[0].url = queryUrl("2022-02-30");
    },
    (b) => {
      b.snapshots[0].url = queryUrl("2022-01-03");
    },
    (b) => {
      b.snapshots[0].url = b.snapshots[0].url.replace(
        "europa.eu",
        "example.org",
      );
    },
  ]) {
    const bad = incoming();
    change(bad);
    assert.throws(() => mergeBook(original, bad));
  }
});
