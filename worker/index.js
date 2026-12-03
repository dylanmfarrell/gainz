const DEFAULT_SOURCE = __DEFAULT_PROGRAM_SOURCE__;

const EMPTY_PROGRESS = () => ({ sets: {}, days: {}, weeks: {} });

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
    id: 'blended-bootleg-program',
    title: 'Blended bootleg-based program',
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
  const object = await bucket.get(key);
  return object ? object.json() : fallback;
}

async function putJsonObject(bucket, key, value) {
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json' },
  });
}

async function getProgram(env) {
  const stored = await readJsonObject(env.BUCKET, 'program.json', null);
  if (stored) return stored;

  const program = parseMarkdown(DEFAULT_SOURCE);
  await putJsonObject(env.BUCKET, 'program.json', program);
  await env.BUCKET.put('uploads/NEW_PROGRAM_WITH_WEIGHTS.md', DEFAULT_SOURCE, {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
  });
  return program;
}

async function getProgress(env) {
  return readJsonObject(env.BUCKET, 'progress.json', EMPTY_PROGRESS());
}

async function saveProgress(env, value) {
  const progress = normalizeProgress(value);
  await putJsonObject(env.BUCKET, 'progress.json', progress);
  return progress;
}

async function saveProgram(env, source) {
  const program = parseMarkdown(source);
  if (!program.weeks.length) throw new Error('No Week headings found');

  const progress = EMPTY_PROGRESS();
  await putJsonObject(env.BUCKET, 'program.json', program);
  await putJsonObject(env.BUCKET, 'progress.json', progress);
  await env.BUCKET.put(`uploads/program-${Date.now()}.md`, source, {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
  });
  return { program, progress };
}

async function readRequestBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return request.json();
  return request.text();
}

async function handleApi(request, env, url) {
  if (url.pathname === '/api/app' && request.method === 'GET') {
    return json({ program: await getProgram(env), progress: await getProgress(env) }, 200, request, env);
  }

  if (url.pathname === '/api/program') {
    if (request.method === 'GET') return json(await getProgram(env), 200, request, env);
    if (request.method === 'DELETE') {
      await env.BUCKET.delete('program.json');
      await env.BUCKET.delete('progress.json');
      return json({ program: await getProgram(env), progress: await getProgress(env) }, 200, request, env);
    }
    if (request.method === 'POST' || request.method === 'PUT') {
      const body = await readRequestBody(request);
      const source = typeof body === 'string' ? body : body?.source;
      if (!source) return errorResponse('Program source is required', 400, request, env);
      return json(await saveProgram(env, source), 200, request, env);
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
    return json(await saveProgram(env, await request.text()), 200, request, env);
  }

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('Origin');
      if (origin && !allowedOrigins(env).includes('*') && !allowedOrigins(env).includes(origin)) {
        return errorResponse('Origin is not allowed', 403, request, env);
      }
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      if (url.pathname.startsWith('/api/')) {
        const response = await handleApi(request, env, url);
        if (response) return response;
        return errorResponse('Not found', 404, request, env);
      }

      return new Response('Not found', { status: 404 });
    } catch (error) {
      const status = /No Week|source is required|Progress must/.test(error?.message || '') ? 400 : 500;
      return errorResponse(error?.message || 'Server error', status, request, env);
    }
  },
};
