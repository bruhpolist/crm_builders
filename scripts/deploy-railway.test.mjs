import test from "node:test";
import assert from "node:assert/strict";
import { deploy, target } from "./deploy-railway.mjs";
const sha = "a".repeat(40);
function fixture(statuses, commit = sha) {
  const calls = [];
  let index = 0;
  const run = async (binary, args) => {
    calls.push([binary, ...args]);
    if (binary === "git") return `${sha}\trefs/heads/main\n`;
    if (args.includes("whoami")) return "Authenticated";
    if (args.includes("status")) return JSON.stringify({ id: target.service });
    if (args.includes("redeploy"))
      return JSON.stringify({ id: "new-deployment" });
    return JSON.stringify([
      { id: "old-deployment", status: "SUCCESS", meta: { commitHash: sha } },
      {
        id: "new-deployment",
        status: statuses[Math.min(index++, statuses.length - 1)],
        meta: { commitHash: commit },
      },
    ]);
  };
  return { run, calls, wait: async () => {}, log: () => {} };
}
test("dry run never starts a deployment", async () => {
  const f = fixture([]);
  await deploy({ ...f, dryRun: true });
  assert.equal(f.calls.length, 3);
  assert.ok(!f.calls.some((c) => c.includes("redeploy")));
});
test("deploy pins remote main and waits for its own deployment, not an older success", async () => {
  const f = fixture(["BUILDING", "SUCCESS"]);
  let healthCalls = 0;
  const result = await deploy({
    ...f,
    request: async () => {
      healthCalls++;
      return { ok: true, json: async () => ({ status: "ok" }) };
    },
  });
  assert.equal(result.sha, sha);
  assert.equal(result.deploymentId, "new-deployment");
  const action = f.calls.find((c) => c.includes("redeploy"));
  assert.equal(action[action.indexOf("--commit") + 1], sha);
  assert.ok(!action.includes("up"));
  assert.equal(f.calls.filter((c) => c.includes("list")).length, 2);
  assert.equal(healthCalls, 1);
});
test("failed deployment does not report success", async () => {
  await assert.rejects(deploy(fixture(["CRASHED"])), /CRASHED/);
});
test("wrong commit and unhealthy public endpoint are rejected", async () => {
  await assert.rejects(deploy(fixture(["SUCCESS"], "b".repeat(40))), /Коммит/);
  await assert.rejects(
    deploy({ ...fixture(["SUCCESS"]), request: async () => ({ ok: false }) }),
    /health/,
  );
});
