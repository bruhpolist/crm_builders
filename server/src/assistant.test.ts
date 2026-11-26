import { z } from "zod";
import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { assistantRoutes } from "./assistant";
test("assistant uses scoped read routes, formats money on server and reports unavailable model", async () => {
  const app = Fastify();
  app.setErrorHandler((error, _req, reply) =>
    reply
      .code(error instanceof z.ZodError ? 400 : 500)
      .send({ error: error instanceof Error ? error.message : "error" }),
  );
  const seen: string[] = [];
  app.get("/api/report", async (req) => {
    seen.push(req.url);
    return {
      totals: { profit: { actual: 24375214, plan: 100 } },
      rows: [],
      projectSummary: [],
    };
  });
  app.get("/api/cashflow", async (req) => {
    seen.push(req.url);
    return {
      opening: 0,
      closing: 0,
      inflow: 0,
      outflow: 0,
      net: 0,
      rows: [],
      payments: [],
    };
  });
  app.get("/api/documents", async (req) => {
    seen.push(req.url);
    return {
      entries: Array.from({ length: 100 }, (_, i) => ({
        id: String(i),
        description: "Описание документа ".repeat(300),
        amount_minor: 100,
      })),
    };
  });
  app.get("/api/history", async (req) => {
    seen.push(req.url);
    return { pnl: {}, months: [] };
  });
  await assistantRoutes(app);
  const original = globalThis.fetch;
  try {
    let prompt = "";
    globalThis.fetch = async (_url, init) => {
      prompt = String(init?.body);
      return new Response(
        JSON.stringify({ message: { content: "243752.14 BYN" } }),
      );
    };
    const body = {
      question: "Прибыль?",
      project: "p1",
      organization: "o1",
      period: "q1",
    };
    const result = await app.inject({
      method: "POST",
      url: "/api/assistant",
      payload: body,
    });
    assert.equal(result.statusCode, 200);
    assert.match(prompt, /243752.14 BYN/);
    assert.ok(!prompt.includes("24375214"));
    assert.equal(seen.length, 4);
    assert.ok(
      seen.every(
        (u) =>
          u.includes("project=p1") &&
          u.includes("organization=o1") &&
          u.includes("period=q1"),
      ),
    );
    const large = await app.inject({
      method: "POST",
      url: "/api/assistant",
      payload: {
        ...body,
        history: Array.from({ length: 8 }, () => ({
          role: "user",
          content: "я".repeat(6000),
        })),
      },
    });
    assert.equal(large.statusCode, 200);
    assert.ok(
      Buffer.byteLength(prompt, "utf8") < 13000,
      "Prompt must fit the model context even with large records and history",
    );
    assert.match(prompt, /243752.14 BYN/);
    globalThis.fetch = async () => {
      throw Error("offline");
    };
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/assistant",
          payload: body,
        })
      ).statusCode,
      503,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/assistant",
          payload: { question: "" },
        })
      ).statusCode,
      400,
    );
  } finally {
    globalThis.fetch = original;
    await app.close();
  }
});
