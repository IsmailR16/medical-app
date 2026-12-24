import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";

// Use the real SDK's response/error handling with offline HTTP fixtures.
const ledger = `
  export const writes = [];
  export async function recordChatUsage(...args) {
    if (args[1] === "grading_area") await new Promise(resolve => setImmediate(resolve));
    writes.push(args);
  }
`;
registerHooks({
  resolve(id, context, next) {
    if (id === "server-only" || id === "@/lib/costs/ledger") {
      const code = id === "server-only" ? "export {}" : ledger;
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(code) };
    }
    if (id === "./patient-prompt") return next(id + ".ts", context);
    return next(id, context);
  },
});

const usage = { prompt_tokens: 500, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 20 } };
let calls, firstStatus, malformedMeta;
process.env.OPENAI_API_KEY = "offline-text-test";
globalThis.fetch = async (_, options) => {
  const body = JSON.parse(options.body);
  const request = ++calls;
  const headers = { "x-request-id": "req-" + request };
  if (firstStatus && request === 1) {
    return Response.json({ error: { message: "provider error" } }, { status: firstStatus, headers });
  }
  const schema = body.response_format?.json_schema.name;
  const content = schema === "area_score" ? '{"items":[]}' :
    schema === "evaluation_meta" ? (malformedMeta ? "{" : "{}") : "Hej!";
  return Response.json({
    id: "completion-" + request, choices: [{ message: { content } }], usage,
  }, { headers });
};
const { writes } = await import("@/lib/costs/ledger");
const { generateEvaluation, generatePatientResponse } = await import("../lib/ai/patient.ts");
const cost = { sessionId: "session" };
const context = {
  simulation: {
    patient: { name: "Anna", gender: "female", age: 25, medications: [] },
    clinical_data: {},
  },
  evaluation: { rubric: { anamnes: {}, kommunikation: {} } },
};
const submission = { primary_diagnosis: "a", treatment_plan: "b", differential_diagnoses: [] };
const history = [{ role: "user", content: "Hej!" }];

beforeEach(() => {
  writes.length = 0;
  calls = 0;
  firstStatus = undefined;
  malformedMeta = false;
});

test("a retried interview records both attempts and only sends usage metadata to the ledger", async () => {
  firstStatus = 429;
  assert.equal(await generatePatientResponse(context, history, cost), "Hej!");
  assert.equal(calls, 2);
  assert.deepEqual(writes, [
    [cost, "interview", "gpt-4.1-mini", null, "req-1"],
    [cost, "interview", "gpt-4.1-mini", { id: "completion-2", _request_id: "req-2", usage }],
  ]);
});

test("non-retryable failures produce a single row without usage", async () => {
  firstStatus = 400;
  await assert.rejects(generatePatientResponse(context, history, cost), { status: 400 });
  assert.equal(calls, 1);
  assert.deepEqual(writes, [[cost, "interview", "gpt-4.1-mini", null, "req-1"]]);
});

test("successful grading keeps rubric order and records one request per area plus meta", async () => {
  const result = await generateEvaluation(context, history, [], submission, cost);
  assert.deepEqual(result.rubric_scores.map((row) => row.area), ["anamnes", "kommunikation"]);
  assert.equal(calls, 3);
  assert.equal(new Set(writes.map((row) => row[3]._request_id)).size, 3);
});

test("a malformed grading response still records all parallel calls before returning", async () => {
  malformedMeta = true;
  await assert.rejects(generateEvaluation(context, history, [], submission, cost), SyntaxError);
  assert.equal(calls, 3);
  assert.deepEqual(writes.map((row) => row[1]).sort(), ["grading_area", "grading_area", "grading_meta"]);
  for (const [ids, , model, result] of writes) {
    assert.deepEqual(ids, cost);
    assert.equal(model, "gpt-5.4-mini");
    assert.deepEqual(result.usage, usage);
  }
});

test("an empty submission skips both the provider and the ledger", async () => {
  const result = await generateEvaluation(context, [], [], submission, cost);
  assert.equal(result.grade, "Clear Fail");
  assert.equal(calls, 0);
  assert.deepEqual(writes, []);
});
