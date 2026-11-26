import test from "node:test";
import assert from "node:assert/strict";
import { splitVat } from "../../shared/vat";
test("VAT gross/net conversions round once in integer minor units", () => {
  assert.deepEqual(splitVat(12000, 2000, "gross"), {
    net: 10000,
    vat: 2000,
    gross: 12000,
  });
  assert.deepEqual(splitVat(10000, 2000, "net"), {
    net: 10000,
    vat: 2000,
    gross: 12000,
  });
  assert.deepEqual(splitVat(1, 2000, "gross"), { net: 1, vat: 0, gross: 1 });
  assert.deepEqual(splitVat(12345, 0, "net"), {
    net: 12345,
    vat: 0,
    gross: 12345,
  });
  for (const rate of [0, 500, 1000, 2000, 2200, 10000])
    for (const amount of [1, 99, 101, 12345, 999999999999]) {
      const v = splitVat(amount, rate, "gross");
      assert.equal(v.gross, v.net + v.vat);
      assert.equal(v.gross, amount);
      assert.ok(Number.isSafeInteger(v.vat));
    }
  assert.throws(() => splitVat(1.5, 2000));
  assert.throws(() => splitVat(100, 10001));
});
