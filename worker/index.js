import { buildOpenAIRequest, countInputTokens, costEstimate, generateProgram, normalizeGeneratedProgram } from './features/generator/index.js';
const DEFAULT_SOURCE = __DEFAULT_PROGRAM_SOURCE__;

const EMPTY_PROGRESS = () => ({ sets: {}, days: {}, weeks: {} });

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function log(level, message, details = {}) {
  console[level](`[worker] ${message}`, details);
}

function getBucket(env) {
  const bucket = env.blended_workout_tracker_data || env.BUCKET;
  if (!bucket) throw new Error('R2 binding blended_workout_tracker_data is not configured');
  return bucket;
}

function allowedOrigins(env) {
  return String(env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const configured = allowedOrigins(env);
  const headers = {
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
  if (origin && (configured.includes('*') || configured.includes(origin))) {
    headers['access-control-allow-origin'] = configured.includes('*') ? '*' : origin;
  }
  return headers;
}

function json(data, status = 200, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(request && env ? corsHeaders(request, env) : {}),
    },
  });
}

function errorResponse(message, status = 400, request, env) {
  return json({ error: message }, status, request, env);
}

function parseMarkdown(source) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const weeks = [];
  let week = null;
  let day = null;
  let exerciseIndex = 0;

  for (const line of lines) {
    const weekMatch = line.match(/^## Week\s+(\d+)/i);
    if (weekMatch) {
      week = { id: `w${weekMatch[1]}`, number: Number(weekMatch[1]), days: [] };
      weeks.push(week);
      day = null;
      continue;
    }

    const dayMatch = line.match(/^### Day\s+([^—-]+)\s*[—-]\s*(.+)$/i);
    if (dayMatch && week) {
      day = {
        id: `d${week.days.length + 1}`,
        title: `Day ${dayMatch[1].trim()} — ${dayMatch[2].trim()}`,
        exercises: [],
      };
      week.days.push(day);
      exerciseIndex = 0;
      continue;
    }

    if (!day || !/^\s*\|/.test(line) || /^\s*\|\s*[-:]+/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 4 || cells[0].toLowerCase() === 'lift') continue;

    const [lift, setsReps, details, weight] = cells;
    if (lift && setsReps) {
      day.exercises.push({
        id: `e${++exerciseIndex}`,
        lift,
        setsReps,
        details,
        weight,
      });
    }
  }

  return {
    id: 'gainz-program',
    title: 'Gainz training program',
    startDate: todayIso(),
    weeks,
  };
}

function normalizeProgress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Progress must be an object');
  }

  return {
    sets: value.sets && typeof value.sets === 'object' ? value.sets : {},
    days: value.days && typeof value.days === 'object' ? value.days : {},
    weeks: value.weeks && typeof value.weeks === 'object' ? value.weeks : {},
  };
}

async function readJsonObject(bucket, key, fallback) {
  log('info', 'R2 get', { key });
  const object = await bucket.get(key);
  log('info', 'R2 get result', { key, found: Boolean(object) });
  return object ? object.json() : fallback;
}

async function putJsonObject(bucket, key, value) {
  log('info', 'R2 put', { key });
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json' },
  });
}

async function getProgram(env) {
  log('info', 'Loading program');
  const bucket = getBucket(env);
  const stored = await readJsonObject(bucket, 'program.json', null);
  if (stored) {
    if (!stored.startDate) {
      stored.startDate = todayIso();
      await putJsonObject(bucket, 'program.json', stored);
    }
    return stored;
  }

  const program = parseMarkdown(DEFAULT_SOURCE);
  await putJsonObject(bucket, 'program.json', program);
  await bucket.put('uploads/NEW_PROGRAM_WITH_WEIGHTS.md', DEFAULT_SOURCE, {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
  });
  return program;
}

async function getProgress(env) {
  log('info', 'Loading progress');
  return readJsonObject(getBucket(env), 'progress.json', EMPTY_PROGRESS());
}

async function saveProgress(env, value) {
  log('info', 'Saving progress');
  const progress = normalizeProgress(value);
  await putJsonObject(getBucket(env), 'progress.json', progress);
  return progress;
}

async function saveProgram(env, source, startDate) {
  log('info', 'Saving program import', { sourceLength: String(source || '').length });
  const program = parseMarkdown(source);
  if (!program.weeks.length) throw new Error('No Week headings found');

  const progress = EMPTY_PROGRESS();
  program.startDate = startDate || todayIso();
  const bucket = getBucket(env);
  await putJsonObject(bucket, 'program.json', program);
  await putJsonObject(bucket, 'progress.json', progress);
  await bucket.put(`uploads/program-${Date.now()}.md`, source, {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
  });
  return { program, progress };
}

async function listPrograms(env) {
  const bucket = getBucket(env);
  const current = await getProgram(env);
  const records = [{ id: 'current', program: current, current: true }];
  const listed = await bucket.list({ prefix: 'programs/', limit: 100 });
  for (const object of listed.objects || []) {
    const stored = await readJsonObject(bucket, object.key, null);
    if (stored?.weeks?.length) records.push({ id: object.key, program: stored, current: false });
  }
  return records.map(({ id, program, current }) => ({
    id,
    title: program.title || 'Untitled program',
    startDate: program.startDate || null,
    weeks: program.weeks?.length || 0,
    current,
  }));
}

async function getSelectedProgram(env, id) {
  const current = await getProgram(env);
  if (!id || id === 'current' || id === current.id) return { program: current, progress: await getProgress(env) };
  if (!String(id).startsWith('programs/')) throw new Error('Invalid source program selection');
  const stored = await readJsonObject(getBucket(env), id, null);
  if (!stored?.weeks?.length) throw new Error('Selected source program was not found');
  return { program: stored, progress: EMPTY_PROGRESS() };
}

async function saveGeneratedProgram(env, value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.weeks) || !value.weeks.length) {
    throw new Error('A generated program with at least one week is required');
  }
  const id = `programs/generated-${Date.now()}.json`;
  await putJsonObject(getBucket(env), id, value);
  return { id, program: value };
}

async function healthCheck(env) {
  const startedAt = Date.now();
  try {
    await getBucket(env).list({ limit: 1 });
    return {
      ok: true,
      api: { ok: true },
      r2: { ok: true },
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  } catch (error) {
    log('error', 'R2 health check failed', { error: error?.stack || error?.message || String(error) });
    return {
      ok: false,
      api: { ok: true },
      r2: { ok: false, error: error?.message || 'R2 unavailable' },
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  }
}

async function readRequestBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return request.json();
  return request.text();
}

async function buildGeneratorContext(env, body) {
  const selected = await getSelectedProgram(env, body?.sourceProgramId);
  const program = selected.program;
  const progress = selected.progress;
  const request = buildOpenAIRequest(program, progress, body || {}, env);
  const inputTokens = await countInputTokens(env, request);
  const maxInputTokens = Number(env.OPENAI_MAX_INPUT_TOKENS || 20000);
  if (inputTokens > maxInputTokens) {
    const error = new Error(`Generator request is too large: ${inputTokens} input tokens exceeds the ${maxInputTokens} token limit`);
    error.status = 413;
    throw error;
  }
  return { program, progress, request, tokenEstimate: { ...costEstimate(env, inputTokens), maxInputTokens } };
}

async function handleApi(request, env, url) {
  if (url.pathname === '/api/health' && request.method === 'GET') {
    const health = await healthCheck(env);
    return json(health, health.ok ? 200 : 503, request, env);
  }

  if (url.pathname === '/api/app' && request.method === 'GET') {
    return json({ program: await getProgram(env), progress: await getProgress(env) }, 200, request, env);
  }

  if (url.pathname === '/api/programs' && request.method === 'GET') {
    return json({ programs: await listPrograms(env) }, 200, request, env);
  }

  if (url.pathname === '/api/programs' && request.method === 'POST') {
    const body = await readRequestBody(request);
    return json({ ok: true, ...(await saveGeneratedProgram(env, body?.program)) }, 201, request, env);
  }

  if (url.pathname === '/api/program/next/estimate' && request.method === 'POST') {
    const body = await readRequestBody(request);
    const context = await buildGeneratorContext(env, typeof body === 'object' ? body : {});
    return json({ ok: true, model: context.request.model, ...context.tokenEstimate }, 200, request, env);
  }

  if (url.pathname === '/api/program/next/preview' && request.method === 'POST') {
    const body = await readRequestBody(request);
    const context = await buildGeneratorContext(env, typeof body === 'object' ? body : {});
    const generated = await generateProgram(env, context.request);
    const program = normalizeGeneratedProgram(generated, todayIso());
    return json({ ok: true, program, tokenEstimate: context.tokenEstimate, sourceProgramId: context.program.id }, 200, request, env);
  }

  if (url.pathname === '/api/program') {
    if (request.method === 'GET') return json(await getProgram(env), 200, request, env);
    if (request.method === 'DELETE') {
      const bucket = getBucket(env);
      await bucket.delete('program.json');
      await bucket.delete('progress.json');
      return json({ program: await getProgram(env), progress: await getProgress(env) }, 200, request, env);
    }
    if (request.method === 'POST' || request.method === 'PUT') {
      const body = await readRequestBody(request);
      const source = typeof body === 'string' ? body : body?.source;
      if (!source) return errorResponse('Program source is required', 400, request, env);
      return json(await saveProgram(env, source, body?.startDate), 200, request, env);
    }
  }

  if (url.pathname === '/api/progress') {
    if (request.method === 'GET') return json(await getProgress(env), 200, request, env);
    if (request.method === 'DELETE') return json(await saveProgress(env, EMPTY_PROGRESS()), 200, request, env);
    if (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH') {
      return json({ progress: await saveProgress(env, await request.json()), ok: true }, 200, request, env);
    }
  }

  if (url.pathname === '/api/import' && request.method === 'POST') {
    const body = await readRequestBody(request);
    const source = typeof body === 'string' ? body : body?.source;
    if (!source) return errorResponse('Program source is required', 400, request, env);
    return json(await saveProgram(env, source, body?.startDate), 200, request, env);
  }

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const requestId = crypto.randomUUID();
    log('info', 'Request started', {
      requestId,
      method: request.method,
      path: url.pathname,
      origin: request.headers.get('Origin') || null,
    });

    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('Origin');
      if (origin && !allowedOrigins(env).includes('*') && !allowedOrigins(env).includes(origin)) {
        log('warn', 'CORS origin rejected', { requestId, origin });
        return errorResponse('Origin is not allowed', 403, request, env);
      }
      log('info', 'Request completed', { requestId, status: 204 });
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      if (url.pathname.startsWith('/api/')) {
        const response = await handleApi(request, env, url);
        if (response) {
          log('info', 'Request completed', { requestId, status: response.status });
          return response;
        }
        log('warn', 'API route not found', { requestId, path: url.pathname });
        return errorResponse('Not found', 404, request, env);
      }

      log('warn', 'Non-API route not found', { requestId, path: url.pathname });
      return new Response('Not found', { status: 404 });
    } catch (error) {
      const status = error?.status || (/Current program must/.test(error?.message || '') ? 409 : /OPENAI_API_KEY|OpenAI/.test(error?.message || '') ? 503 : /No Week|source is required|Progress must|Invalid source|Selected source|generated program/.test(error?.message || '') ? 400 : 500);
      log('error', 'Request failed', {
        requestId,
        method: request.method,
        path: url.pathname,
        status,
        error: error?.stack || error?.message || String(error),
      });
      return errorResponse(error?.message || 'Server error', status, request, env);
    }
  },
};
