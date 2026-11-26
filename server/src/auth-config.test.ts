import test from "node:test";
import assert from "node:assert/strict";
import { authConfig } from "./auth-config";
const production = {
  NODE_ENV: "production",
  APP_ORIGIN: "https://crm.example.com",
  ADMIN_PASSWORD: "long-admin-password-for-tests",
  FINANCIER_PASSWORD: "long-financier-password-for-tests",
  LOGIST_PASSWORD: "long-logist-password-for-tests",
};
test("production requires HTTPS origin and strong secrets for every role", () => {
  assert.equal(authConfig(production).production, true);
  assert.throws(() => authConfig({ ...production, ADMIN_PASSWORD: "admin" }));
  assert.throws(() =>
    authConfig({ ...production, LOGIST_PASSWORD: undefined }),
  );
  assert.throws(() =>
    authConfig({ ...production, APP_ORIGIN: "http://crm.example.com" }),
  );
  assert.throws(() =>
    authConfig({ ...production, APP_ORIGIN: "https://crm.example.com/" }),
  );
  assert.equal(authConfig({}).passwords.admin, "admin");
});
