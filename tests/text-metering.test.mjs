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
let calls, firstStatus, malformedMeta, patientContent, finishReason;
const requests = [];
process.env.OPENAI_API_KEY = "offline-text-test";
globalThis.fetch = async (_, options) => {
  const body = JSON.parse(options.body);
  requests.push(body);
  const request = ++calls;
  const headers = { "x-request-id": "req-" + request };
  if (firstStatus && request === 1) {
    return Response.json({ error: { message: "provider error" } }, { status: firstStatus, headers });
  }
  const schema = body.response_format?.json_schema.name;
  const content = schema === "area_score" ? '{"items":[]}' :
    schema === "evaluation_meta" ? (malformedMeta ? "{" : "{}") : patientContent;
  return Response.json({
    id: "completion-" + request, choices: [{ message: { content }, finish_reason: finishReason }], usage,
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
  delete process.env.OPENAI_INTERVIEW_MODEL;
  writes.length = 0;
  requests.length = 0;
  calls = 0;
  patientContent = "Hej!";
  finishReason = "stop";
  firstStatus = undefined;
  malformedMeta = false;
});

test("Luna receives the Swedish role and complete chat history with reasoning disabled", async () => {
  const turns = [...history, { role: "assistant", content: "Hej!" }, { role: "user", content: "Hur mår du?" }];
  assert.equal(await generatePatientResponse(context, turns, cost), "Hej!");
  assert.equal(requests.length, 1);
  const { messages, ...params } = requests[0];
  assert.deepEqual(params, { model: "gpt-6-luna", max_completion_tokens: 500, reasoning_effort: "none", store: false });
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /patienten Anna/);
  assert.match(messages[0].content, /Svara alltid på svenska/);
  assert.deepEqual(messages.slice(1), turns);
});

test("an explicit override uses the selected model's parameters and price key", async () => {
  process.env.OPENAI_INTERVIEW_MODEL = "gpt-4.1-mini";
  await generatePatientResponse(context, history, cost);
  assert.equal(requests[0].model, "gpt-4.1-mini");
  assert.equal(requests[0].max_tokens, 500);
  assert.equal(requests[0].temperature, 0.6);
  assert.equal(requests[0].reasoning_effort, undefined);
  assert.equal(writes[0][2], "gpt-4.1-mini");
  process.env.OPENAI_INTERVIEW_MODEL = "gpt-5.4-mini";
  await generatePatientResponse(context, history, cost);
  assert.equal(requests[1].model, "gpt-5.4-mini");
  assert.equal(requests[1].reasoning_effort, "none");
  assert.equal(writes[1][2], "gpt-5.4-mini");
  process.env.OPENAI_INTERVIEW_MODEL = "unpriced";
  await assert.rejects(generatePatientResponse(context, history, cost), /OPENAI_INTERVIEW_MODEL/);
  assert.equal(calls, 2);
});

test("empty or truncated patient turns use the Swedish fallback and retain usage", async () => {
  patientContent = "   ";
  const fallback = "Jag förstår inte riktigt. Kan du fråga igen?";
  assert.equal(await generatePatientResponse(context, history, cost), fallback);
  patientContent = "Jag har aldrig";
  finishReason = "length";
  assert.equal(await generatePatientResponse(context, history, cost), fallback);
  assert.equal(writes.length, 2);
  assert.equal(calls, 2);
});

test("a retried interview records both attempts and only sends usage metadata to the ledger", async () => {
  firstStatus = 429;
  assert.equal(await generatePatientResponse(context, history, cost), "Hej!");
  assert.equal(calls, 2);
  assert.deepEqual(writes, [
    [cost, "interview", "gpt-6-luna", null, "req-1"],
    [cost, "interview", "gpt-6-luna", { id: "completion-2", _request_id: "req-2", usage }],
  ]);
});

test("non-retryable failures produce a single row without usage", async () => {
  firstStatus = 400;
  await assert.rejects(generatePatientResponse(context, history, cost), { status: 400 });
  assert.equal(calls, 1);
  assert.deepEqual(writes, [[cost, "interview", "gpt-6-luna", null, "req-1"]]);
});

test("successful grading keeps rubric order and records one request per area plus meta", async () => {
  process.env.OPENAI_INTERVIEW_MODEL = "gpt-6-luna";
  const result = await generateEvaluation(context, history, [], submission, cost);
  assert.deepEqual(result.rubric_scores.map((row) => row.area), ["anamnes", "kommunikation"]);
  assert.equal(calls, 3);
  assert.ok(requests.every(body => body.model === "gpt-5.4-mini"));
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
