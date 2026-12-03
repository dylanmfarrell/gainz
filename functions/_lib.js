import { DEFAULT_SOURCE } from './_generated.js';

export function parseMarkdown(source) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const weeks = []; let week = null; let day = null; let exerciseIndex = 0;
  for (const line of lines) {
    const wm = line.match(/^## Week\s+(\d+)/i);
    if (wm) { week = { id:`w${wm[1]}`, number:Number(wm[1]), days:[] }; weeks.push(week); day = null; continue; }
    const dm = line.match(/^### Day\s+([^—-]+)\s*[—-]\s*(.+)$/i);
    if (dm && week) { day = { id:`d${week.days.length + 1}`, title:`Day ${dm[1].trim()} — ${dm[2].trim()}`, exercises:[] }; week.days.push(day); exerciseIndex = 0; continue; }
    if (!day || !/^\s*\|/.test(line) || /^\s*\|\s*[-:]+/.test(line)) continue;
    const cells = line.split('|').slice(1,-1).map(x=>x.trim());
    if (cells.length < 4 || cells[0].toLowerCase() === 'lift') continue;
    const [lift, setsReps, details, weight] = cells;
    if (lift && setsReps) day.exercises.push({ id:`e${++exerciseIndex}`, lift, setsReps, details, weight });
  }
  return { id:'blended-bootleg-program', title:'Blended bootleg-based program', weeks };
}

export async function getProgram(env) {
  const object = await env.BUCKET?.get('program.json');
  if (object) return object.json();
  const program = parseMarkdown(DEFAULT_SOURCE);
  await env.BUCKET?.put('program.json', JSON.stringify(program), { httpMetadata:{contentType:'application/json'} });
  await env.BUCKET?.put('uploads/NEW_PROGRAM_WITH_WEIGHTS.md', DEFAULT_SOURCE, { httpMetadata:{contentType:'text/markdown'} });
  return program;
}

export async function getProgress(env) {
  const object = await env.BUCKET?.get('progress.json');
  return object ? object.json() : { sets:{}, days:{}, weeks:{} };
}

export function json(data, status=200) { return new Response(JSON.stringify(data), { status, headers:{'content-type':'application/json','cache-control':'no-store'} }); }
