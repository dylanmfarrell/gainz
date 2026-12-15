const DEFAULT_MODEL = 'gpt-4o-mini';

export const GENERATOR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string' },
    emphasis: { type: 'string' },
    weeks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          number: { type: 'integer' },
          days: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                number: { type: 'integer' },
                title: { type: 'string' },
                exercises: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      lift: { type: 'string' },
                      setsReps: { type: 'string' },
                      weight: { type: 'string' },
                      details: { type: 'string' },
                      sourceLift: { type: 'string' },
                      changeReason: { type: 'string' },
                    },
                    required: ['lift', 'setsReps', 'weight', 'details', 'sourceLift', 'changeReason'],
                  },
                },
              },
              required: ['number', 'title', 'exercises'],
            },
          },
        },
        required: ['number', 'days'],
      },
    },
  },
  required: ['title', 'emphasis', 'weeks'],
};

function setCount(value) {
  return String(value || '').split(',').reduce((total, chunk) => {
    const match = chunk.trim().match(/(\d+)x/i);
    return total + (match ? Number(match[1]) : 1);
  }, 0) || 1;
}

function compactProgram(program) {
  return program.weeks.map((week) => ({
    number: week.number,
    days: week.days.map((day) => ({
      title: day.title,
      exercises: day.exercises.map(({ lift, setsReps, weight, details }) => ({ lift, setsReps, weight, details })),
    })),
  }));
}

async function getOpenAIKey(env) {
  const secretBinding = env.OPENAI_API_KEY_SECRET;
  if (secretBinding && typeof secretBinding.get === 'function') {
    const key = await secretBinding.get();
    if (key) return key;
  }
  if (env.OPENAI_API_KEY) return env.OPENAI_API_KEY;
  throw new Error('OPENAI_API_KEY secret is not configured');
}

export function buildPerformanceSummary(program, progress) {
  const exercises = [];
  for (const week of program.weeks) {
    for (const day of week.days) {
      for (const exercise of day.exercises) {
        const totalSets = setCount(exercise.setsReps);
        const completedSets = Array.from({ length: totalSets }, (_, index) => progress.sets?.[`${week.id}::${day.id}::${exercise.id}::${index}`]).filter(Boolean).length;
        const existing = exercises.find((item) => item.lift === exercise.lift);
        if (existing) {
          existing.completedSets += completedSets;
          existing.totalSets += totalSets;
          existing.weeksPerformed.add(week.number);
        } else {
          exercises.push({
            lift: exercise.lift,
            setsReps: exercise.setsReps,
            weight: exercise.weight,
            details: exercise.details,
            completedSets,
            totalSets,
            weeksPerformed: new Set([week.number]),
          });
        }
      }
    }
  }
  return exercises.map((exercise) => ({
    ...exercise,
    completionRate: exercise.totalSets ? Number((exercise.completedSets / exercise.totalSets).toFixed(3)) : 0,
    weeksPerformed: [...exercise.weeksPerformed],
  }));
}

export function buildOpenAIRequest(program, progress, settings = {}, env) {
  const model = env.OPENAI_MODEL || DEFAULT_MODEL;
  const developer = `You design the next Gainz training block. Create a genuinely new block using the athlete's completed program and performance summary. Change exercises, sets, reps, and weights where appropriate. Preserve training balance and recovery. Use only exercises present in the current program or obvious variations of them. Do not provide medical advice. Return only the requested structured object.`;
  const user = JSON.stringify({
    settings: {
      emphasis: settings.emphasis || 'strength and power',
      durationWeeks: Number(settings.durationWeeks) || program.weeks.length,
    },
    currentProgram: compactProgram(program),
    performanceSummary: buildPerformanceSummary(program, progress),
  });
  return {
    model,
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: developer }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'gainz_next_program',
        strict: true,
        schema: GENERATOR_SCHEMA,
      },
    },
    store: false,
  };
}

export async function countInputTokens(env, request) {
  const apiKey = await getOpenAIKey(env);
  const { store, ...tokenCountRequest } = request;
  const response = await fetch('https://api.openai.com/v1/responses/input_tokens', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(tokenCountRequest),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || `OpenAI token count failed (${response.status})`);
  return body.input_tokens;
}

export function costEstimate(env, inputTokens) {
  const outputTokens = Number(env.OPENAI_ESTIMATED_OUTPUT_TOKENS || 1600);
  const inputRate = Number(env.OPENAI_INPUT_USD_PER_1M || 0);
  const outputRate = Number(env.OPENAI_OUTPUT_USD_PER_1M || 0);
  const inputCost = inputTokens * inputRate / 1_000_000;
  const outputCost = outputTokens * outputRate / 1_000_000;
  return {
    inputTokens,
    estimatedOutputTokens: outputTokens,
    estimatedTotalTokens: inputTokens + outputTokens,
    estimatedUsd: inputRate && outputRate ? Number((inputCost + outputCost).toFixed(6)) : null,
    pricingConfigured: Boolean(inputRate && outputRate),
  };
}

export async function generateProgram(env, request) {
  const apiKey = await getOpenAIKey(env);
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || `OpenAI generation failed (${response.status})`);
  const text = body.output_text || body.output?.flatMap((item) => item.content || []).find((item) => item.type === 'output_text')?.text;
  if (!text) throw new Error('OpenAI returned no structured program');
  return JSON.parse(text);
}

export function normalizeGeneratedProgram(block, startDate) {
  const program = {
    id: `gainz-program-${Date.now()}`,
    title: block.title || 'Gainz next training block',
    startDate,
    emphasis: block.emphasis || 'strength and power',
    weeks: (block.weeks || []).map((week, weekIndex) => ({
      id: `w${weekIndex + 1}`,
      number: week.number || weekIndex + 1,
      days: (week.days || []).map((day, dayIndex) => ({
        id: `d${dayIndex + 1}`,
        title: day.title || `Day ${dayIndex + 1}`,
        exercises: (day.exercises || []).map((exercise, exerciseIndex) => ({
          id: `e${exerciseIndex + 1}`,
          lift: exercise.lift,
          setsReps: exercise.setsReps,
          weight: exercise.weight,
          details: exercise.details,
          sourceLift: exercise.sourceLift,
          changeReason: exercise.changeReason,
        })),
      })),
    })),
  };
  if (!program.weeks.length || program.weeks.some((week) => !week.days.length)) throw new Error('Generated program is incomplete');
  return program;
}
