import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  buildOpenAIRequest,
  countInputTokens,
  costEstimate,
  generateProgram,
  normalizeGeneratedProgram,
} from '../worker/features/generator/index.js';

async function readDevVars() {
  const source = await readFile(new URL('../worker/.dev.vars', import.meta.url), 'utf8').catch(() => '');
  return Object.fromEntries(source.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#') && line.includes('=')).map((line) => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '')];
  }));
}

const devVars = await readDevVars();
const apiKey = process.env.OPENAI_API_KEY || devVars.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || devVars.OPENAI_MODEL || 'gpt-6-luna';
const maxInputTokens = Number(process.env.OPENAI_MAX_INPUT_TOKENS || devVars.OPENAI_MAX_INPUT_TOKENS || 20000);

const program = {
  id: 'integration-test-program',
  title: 'Gainz integration test block',
  weeks: [
    {
      id: 'w1',
      number: 1,
      days: [
        {
          id: 'd1',
          title: 'Lower strength',
          exercises: [
            { id: 'e1', lift: 'Back squat', setsReps: '3x5', weight: '225', details: 'Controlled reps' },
            { id: 'e2', lift: 'Romanian deadlift', setsReps: '3x8', weight: '185', details: 'Hamstring focus' },
          ],
        },
        {
          id: 'd2',
          title: 'Upper strength',
          exercises: [
            { id: 'e1', lift: 'Bench press', setsReps: '3x5', weight: '165', details: 'Pause briefly at chest' },
            { id: 'e2', lift: 'Barbell row', setsReps: '3x8', weight: '135', details: 'Strict torso position' },
          ],
        },
      ],
    },
  ],
};

const progress = {
  sets: {
    'w1::d1::e1::0': true, 'w1::d1::e1::1': true, 'w1::d1::e1::2': true,
    'w1::d1::e2::0': true, 'w1::d1::e2::1': true,
    'w1::d2::e1::0': true, 'w1::d2::e1::1': true, 'w1::d2::e1::2': true,
    'w1::d2::e2::0': true, 'w1::d2::e2::1': true, 'w1::d2::e2::2': true,
  },
};

test('generates and validates a program with the configured OpenAI model', { skip: !apiKey }, async () => {
  const env = {
    OPENAI_API_KEY: apiKey,
    OPENAI_MODEL: model,
    OPENAI_ESTIMATED_OUTPUT_TOKENS: process.env.OPENAI_ESTIMATED_OUTPUT_TOKENS || devVars.OPENAI_ESTIMATED_OUTPUT_TOKENS || '1600',
    OPENAI_INPUT_USD_PER_1M: process.env.OPENAI_INPUT_USD_PER_1M || devVars.OPENAI_INPUT_USD_PER_1M || '0',
    OPENAI_OUTPUT_USD_PER_1M: process.env.OPENAI_OUTPUT_USD_PER_1M || devVars.OPENAI_OUTPUT_USD_PER_1M || '0',
  };
  const request = buildOpenAIRequest(program, progress, { emphasis: 'strength and power', durationWeeks: 4 }, env);
  const inputTokens = await countInputTokens(env, request);
  assert.ok(Number.isInteger(inputTokens) && inputTokens > 0, `Expected a positive input token count, got ${inputTokens}`);
  assert.ok(inputTokens <= maxInputTokens, `Input token count ${inputTokens} exceeds ${maxInputTokens}`);

  const estimate = costEstimate(env, inputTokens);
  console.log(`[generator integration] model=${model} inputTokens=${estimate.inputTokens} estimatedTotalTokens=${estimate.estimatedTotalTokens} estimatedUsd=${estimate.estimatedUsd ?? 'not configured'}`);

  const generated = await generateProgram(env, request);
  const normalized = normalizeGeneratedProgram(generated, new Date().toISOString().slice(0, 10));
  assert.ok(normalized.title, 'Generated program must have a title');
  assert.ok(normalized.weeks.length > 0, 'Generated program must include at least one week');
  assert.ok(normalized.weeks.every((week) => week.days.length > 0), 'Every generated week must include a day');
  assert.ok(normalized.weeks.every((week) => week.days.every((day) => day.exercises.length > 0)), 'Every generated day must include an exercise');
});

if (!apiKey) {
  console.warn('Skipping OpenAI integration test: set OPENAI_API_KEY to run it.');
}
