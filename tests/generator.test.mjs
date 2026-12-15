import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOpenAIRequest,
  buildPerformanceSummary,
  countInputTokens,
  costEstimate,
  normalizeGeneratedProgram,
} from '../worker/features/generator/index.js';

const program = {
  id: 'current-program',
  weeks: [{
    id: 'w1',
    number: 1,
    days: [{
      id: 'd1',
      title: 'Day 1',
      exercises: [{ id: 'e1', lift: 'Back squat', setsReps: '2x5, 1x8', weight: '225, 185', details: 'Controlled tempo' }],
    }],
  }],
};

test('buildPerformanceSummary counts variable-rep sets', () => {
  const summary = buildPerformanceSummary(program, {
    sets: { 'w1::d1::e1::0': true, 'w1::d1::e1::2': true },
  });

  assert.equal(summary[0].totalSets, 3);
  assert.equal(summary[0].completedSets, 2);
  assert.equal(summary[0].completionRate, 0.667);
});

test('buildOpenAIRequest creates a strict structured-output request', () => {
  const request = buildOpenAIRequest(program, { sets: {} }, { emphasis: 'hypertrophy', durationWeeks: 8 }, { OPENAI_MODEL: 'gpt-6-luna' });
  const userPayload = JSON.parse(request.input[1].content[0].text);

  assert.equal(request.model, 'gpt-6-luna');
  assert.equal(request.store, false);
  assert.equal(request.text.format.type, 'json_schema');
  assert.equal(request.text.format.strict, true);
  assert.equal(userPayload.settings.emphasis, 'hypertrophy');
  assert.equal(userPayload.settings.durationWeeks, 8);
  assert.equal(userPayload.performanceSummary[0].lift, 'Back squat');
});

test('costEstimate calculates input and estimated output cost', () => {
  const estimate = costEstimate({
    OPENAI_ESTIMATED_OUTPUT_TOKENS: '1600',
    OPENAI_INPUT_USD_PER_1M: '0.10',
    OPENAI_OUTPUT_USD_PER_1M: '0.50',
  }, 10000);

  assert.deepEqual(estimate, {
    inputTokens: 10000,
    estimatedOutputTokens: 1600,
    estimatedTotalTokens: 11600,
    estimatedUsd: 0.0018,
    pricingConfigured: true,
  });
});

test('countInputTokens calls the OpenAI input token endpoint without generating', async () => {
  const originalFetch = globalThis.fetch;
  let call;
  globalThis.fetch = async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({ input_tokens: 321 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const tokens = await countInputTokens({ OPENAI_API_KEY_SECRET: { get: async () => 'test-key' } }, { model: 'gpt-6-luna', input: [], store: false });
    assert.equal(tokens, 321);
    assert.equal(call.url, 'https://api.openai.com/v1/responses/input_tokens');
    assert.equal(call.options.method, 'POST');
    assert.equal(call.options.headers.authorization, 'Bearer test-key');
    assert.equal(JSON.parse(call.options.body).store, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('normalizeGeneratedProgram adds Gainz IDs and rejects empty output', () => {
  const normalized = normalizeGeneratedProgram({
    title: 'Block 2',
    emphasis: 'strength',
    weeks: [{ number: 1, days: [{ title: 'Day 1', exercises: [{ lift: 'Deadlift', setsReps: '3x3', weight: '315', details: 'Heavy', sourceLift: 'Deadlift', changeReason: 'Progression' }] }] }],
  }, '2026-12-14');

  assert.equal(normalized.startDate, '2026-12-14');
  assert.equal(normalized.weeks[0].id, 'w1');
  assert.equal(normalized.weeks[0].days[0].exercises[0].id, 'e1');
  assert.throws(() => normalizeGeneratedProgram({ title: 'Empty', weeks: [] }, '2026-12-14'), /incomplete/);
});
