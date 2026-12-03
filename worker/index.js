const DEFAULT_SOURCE = __DEFAULT_PROGRAM_SOURCE__;
const ASSET_CSS = __DEFAULT_CSS__;
const ASSET_JS = __DEFAULT_JS__;
const PAGE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Blended Workout Tracker</title><link rel="stylesheet" href="/styles.css" /></head><body><main class="shell"><header><div><div class="eyebrow">Training log</div><h1>Blended Workout Tracker</h1><p class="lede">A simple current-day view for the 12-week bootleg-based program, with set, day, and week completion saved to Cloudflare R2.</p></div><div class="actions"><label class="button secondary" for="file-input">Load program file</label><input id="file-input" type="file" accept=".md,text/markdown,text/plain" hidden /></div></header><nav class="tabs"><button class="tab active" data-view="today">Today</button><button class="tab" data-view="list">Weeks and days</button></nav><section id="app"></section></main><div id="toast" class="toast"></div><script src="/app.js" defer></script></body></html>`;

const APP_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Blended Workout Tracker</title>
  <style>
    :root { color-scheme: dark; --bg:#0e1117; --panel:#171c25; --panel-2:#1e2632; --text:#f4f6fa; --muted:#9da8b8; --line:#303b4b; --accent:#d6ff5f; --accent-ink:#152000; --good:#75df9b; --warn:#ffcc66; }
    * { box-sizing:border-box; }
    body { margin:0; background:radial-gradient(circle at 20% 0%,#1e2937 0,#0e1117 42%); color:var(--text); font:16px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif; }
    button,input { font:inherit; }
    button { cursor:pointer; border:0; }
    .shell { width:min(1120px,calc(100% - 32px)); margin:0 auto; padding:30px 0 60px; }
    header { display:flex; justify-content:space-between; gap:20px; align-items:flex-start; margin-bottom:24px; }
    h1,h2,h3,p { margin:0; }
    h1 { font-size:clamp(30px,5vw,52px); letter-spacing:-.05em; line-height:1; }
    .eyebrow { color:var(--accent); font-size:12px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; margin-bottom:12px; }
    .lede { color:var(--muted); max-width:640px; margin-top:12px; }
    .actions { display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end; }
    .button { background:var(--accent); color:var(--accent-ink); padding:11px 15px; border-radius:10px; font-weight:800; }
    .button.secondary { background:var(--panel-2); color:var(--text); border:1px solid var(--line); }
    .button:disabled { opacity:.45; cursor:not-allowed; }
    .tabs { display:flex; gap:6px; margin:20px 0; border-bottom:1px solid var(--line); }
    .tab { background:transparent; color:var(--muted); padding:12px 4px; margin-right:18px; border-bottom:2px solid transparent; }
    .tab.active { color:var(--text); border-color:var(--accent); }
    .hero { display:grid; grid-template-columns:1.4fr .6fr; gap:16px; margin-bottom:16px; }
    .card { background:rgba(23,28,37,.88); border:1px solid var(--line); border-radius:18px; padding:20px; box-shadow:0 12px 30px rgba(0,0,0,.14); }
    .status-line { display:flex; align-items:center; gap:10px; color:var(--muted); margin-top:9px; }
    .dot { width:10px; height:10px; border-radius:50%; background:var(--muted); display:inline-block; }
    .dot.complete { background:var(--good); } .dot.progress { background:var(--warn); }
    .progress-bar { height:10px; background:#27313e; border-radius:99px; overflow:hidden; margin-top:16px; }
    .progress-fill { height:100%; background:var(--accent); transition:width .2s ease; }
    .stat { font-size:42px; font-weight:850; letter-spacing:-.05em; }
    .muted { color:var(--muted); }
    .day-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; margin:25px 0 12px; }
    .exercise-list { display:grid; gap:10px; }
    .exercise { background:var(--panel); border:1px solid var(--line); border-radius:15px; padding:16px; }
    .exercise-top { display:flex; justify-content:space-between; gap:16px; }
    .exercise h3 { font-size:18px; }
    .weight { color:var(--accent); font-weight:800; white-space:nowrap; }
    .exercise-meta { display:flex; gap:12px; flex-wrap:wrap; color:var(--muted); font-size:14px; margin-top:4px; }
    .sets { display:flex; flex-wrap:wrap; gap:8px; margin-top:15px; }
    .set { display:flex; align-items:center; gap:7px; padding:8px 10px; border:1px solid var(--line); border-radius:9px; color:var(--muted); }
    .set.done { border-color:rgba(117,223,155,.55); color:var(--good); background:rgba(117,223,155,.08); }
    .set input { accent-color:var(--accent); width:18px; height:18px; }
    .day-actions { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }
    .list { display:grid; gap:10px; }
    .week { background:var(--panel); border:1px solid var(--line); border-radius:15px; overflow:hidden; }
    .week-head { display:flex; justify-content:space-between; gap:12px; padding:16px 18px; background:var(--panel-2); }
    .day-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:13px 18px; border-top:1px solid var(--line); }
    .day-row.current { border-left:4px solid var(--accent); padding-left:14px; }
    .badge { border:1px solid var(--line); border-radius:999px; padding:4px 9px; font-size:12px; color:var(--muted); white-space:nowrap; }
    .badge.complete { color:var(--good); border-color:rgba(117,223,155,.45); } .badge.progress { color:var(--warn); border-color:rgba(255,204,102,.5); }
    .empty { padding:36px; text-align:center; color:var(--muted); border:1px dashed var(--line); border-radius:16px; }
    .file { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:14px; }
    input[type=file] { color:var(--muted); max-width:100%; }
    .toast { position:fixed; bottom:20px; left:50%; transform:translateX(-50%); background:var(--text); color:var(--bg); padding:10px 14px; border-radius:10px; font-weight:700; display:none; }
    @media (max-width:720px) { .shell{width:min(100% - 20px,1120px);padding-top:20px} header,.hero{display:block} .actions{justify-content:flex-start;margin-top:18px} .card + .card{margin-top:12px} .day-heading{display:block} .day-heading .button{margin-top:12px} .exercise-top{display:block} .weight{display:block;margin-top:7px} }
  </style>
</head>
<body>
  <main class="shell">
    <header>
      <div><div class="eyebrow">Training log</div><h1>Blended Workout Tracker</h1><p class="lede">A simple current-day view for the 12-week bootleg-based program, with set, day, and week completion saved to Cloudflare R2.</p></div>
      <div class="actions"><label class="button secondary" for="file-input">Load program file</label><input id="file-input" type="file" accept=".md,text/markdown,text/plain" hidden /></div>
    </header>
    <nav class="tabs"><button class="tab active" data-view="today">Today</button><button class="tab" data-view="list">Weeks and days</button></nav>
    <section id="app"></section>
  </main>
  <div id="toast" class="toast"></div>
  <script>
    const app = document.getElementById('app');
    const toast = document.getElementById('toast');
    let data = { program:null, progress:{sets:{},days:{},weeks:{}} };
    let view = 'today';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const key = (...parts) => parts.join('::');
    const setCount = value => {
      const s = String(value || '');
      let total = 0;
      for (const chunk of s.split(',')) { const m = chunk.trim().match(/(\d+)x/i); total += m ? Number(m[1]) : (/^\d+$/.test(chunk.trim()) ? 1 : 0); }
      return total || 1;
    };
    function allDays(){ return (data.program?.weeks || []).flatMap(w => w.days.map(d => ({...d,week:w}))); }
    function dayStatus(w,d){ const k=key(w.id,d.id); if(data.progress.days[k]) return 'complete'; const total=d.exercises.reduce((n,e)=>n+setCount(e.setsReps),0); const done=d.exercises.reduce((n,e)=>n+Array.from({length:setCount(e.setsReps)},(_,i)=>data.progress.sets[key(w.id,d.id,e.id,i)]?1:0).reduce((a,b)=>a+b,0),0); return done ? 'progress' : 'not-started'; }
    function weekStatus(w){ const statuses=w.days.map(d=>dayStatus(w,d)); return statuses.every(s=>s==='complete') ? 'complete' : statuses.some(s=>s!=='not-started') ? 'progress' : 'not-started'; }
    function current(){ const days=allDays(); return days.find(x=>dayStatus(x.week,x)!=='complete') || days[days.length-1]; }
    function statusBadge(status){ const label=status==='not-started'?'Not started':status==='progress'?'In progress':'Complete'; return '<span class="badge '+status+'">'+label+'</span>'; }
    function progressForDay(w,d){ let total=0,done=0; d.exercises.forEach(e=>{const n=setCount(e.setsReps); total+=n; for(let i=0;i<n;i++) if(data.progress.sets[key(w.id,d.id,e.id,i)]) done++;}); return {total,done}; }
    function renderToday(){
      if(!data.program) { app.innerHTML='<div class="empty"><h2>No program loaded</h2><p>Choose the standardized <code>NEW_PROGRAM_WITH_WEIGHTS.md</code> file above to load the program into the tracker.</p></div>'; return; }
      const c=current(), p=progressForDay(c.week,c), pct=p.total?Math.round(p.done/p.total*100):0, complete=dayStatus(c.week,c)==='complete';
      app.innerHTML='<div class="hero"><div class="card"><div class="eyebrow">Current day</div><h2>Week '+esc(c.week.number)+' · '+esc(c.title)+'</h2><div class="status-line"><span class="dot '+(complete?'complete':p.done?'progress':'')+'"></span>'+statusBadge(complete?'complete':p.done?'progress':'not-started')+' <span>'+p.done+' of '+p.total+' sets checked</span></div><div class="progress-bar"><div class="progress-fill" style="width:'+pct+'%"></div></div></div><div class="card"><div class="eyebrow">Block progress</div><div class="stat">'+(data.program.weeks.filter(w=>weekStatus(w)==='complete').length)+' / '+data.program.weeks.length+'</div><div class="muted">weeks complete</div></div></div><div class="day-heading"><div><div class="eyebrow">Session details</div><h2>'+esc(c.title)+'</h2></div><button class="button" id="complete-day" '+(complete?'disabled':'')+'>'+ (complete?'Day complete':'Mark day complete') +'</button></div><div class="exercise-list">'+c.exercises.map((e,ei)=>{const n=setCount(e.setsReps); return '<article class="exercise"><div class="exercise-top"><div><h3>'+esc(e.lift)+'</h3><div class="exercise-meta"><span>'+esc(e.setsReps)+'</span><span>'+esc(e.details)+'</span></div></div><div class="weight">'+esc(e.weight)+'</div></div><div class="sets">'+Array.from({length:n},(_,i)=>{const checked=!!data.progress.sets[key(c.week.id,c.id,e.id,i)]; return '<label class="set '+(checked?'done':'')+'"><input type="checkbox" data-set="'+esc(key(c.week.id,c.id,e.id,i))+'" '+(checked?'checked':'')+' /> Set '+(i+1)+'</label>';}).join('')+'</div></article>';}).join('')+'</div>';
      document.querySelectorAll('[data-set]').forEach(el=>el.addEventListener('change', async e=>{data.progress.sets[e.target.dataset.set]=e.target.checked; await save(); render();}));
      document.getElementById('complete-day').addEventListener('click', async()=>{data.progress.days[key(c.week.id,c.id)]=true; c.exercises.forEach(e=>{for(let i=0;i<setCount(e.setsReps);i++) data.progress.sets[key(c.week.id,c.id,e.id,i)]=true;}); if(c.week.days.every(d=>data.progress.days[key(c.week.id,d.id)])) data.progress.weeks[c.week.id]=true; await save(); render();});
    }
    function renderList(){ if(!data.program){renderToday();return;} app.innerHTML='<div class="card"><div class="eyebrow">Program map</div><h2>Weeks and days</h2><p class="muted" style="margin-top:7px">The next incomplete day is highlighted. Set progress rolls up into day and week status.</p></div><div class="list" style="margin-top:16px">'+data.program.weeks.map(w=>'<section class="week"><div class="week-head"><strong>Week '+esc(w.number)+'</strong>'+statusBadge(weekStatus(w))+'</div>'+w.days.map(d=>{const is=current()?.id===d.id&&current()?.week.id===w.id; return '<div class="day-row '+(is?'current':'')+'"><div><strong>'+esc(d.title)+'</strong><div class="muted">'+progressForDay(w,d).done+' / '+progressForDay(w,d).total+' sets</div></div>'+statusBadge(dayStatus(w,d))+'</div>';}).join('')+'</section>').join('')+'</div>'; }
    function render(){document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===view)); view==='today'?renderToday():renderList();}
    async function save(){const r=await fetch('/api/progress',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data.progress)}); if(!r.ok) flash('Could not save progress');}
    function flash(message){toast.textContent=message;toast.style.display='block';setTimeout(()=>toast.style.display='none',2200);}
    document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{view=t.dataset.view;render();}));
    document.getElementById('file-input').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const text=await f.text();const r=await fetch('/api/import',{method:'POST',headers:{'content-type':'text/plain'},body:text});if(!r.ok){flash('Import failed');return;}data=await r.json();view='today';render();flash('Program loaded and saved');});
    fetch('/api/app').then(r=>r.json()).then(x=>{data=x;render();}).catch(()=>{app.innerHTML='<div class="empty">Unable to load saved program data.</div>';});
  </script>
</body>
</html>`;

function parseMarkdown(source) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const weeks = []; let week = null; let day = null; let exerciseIndex = 0;
  for (const line of lines) {
    const wm = line.match(/^## Week\s+(\d+)/i);
    if (wm) { week = { id: `w${wm[1]}`, number: Number(wm[1]), days: [] }; weeks.push(week); day = null; continue; }
    const dm = line.match(/^### Day\s+([^—-]+)\s*[—-]\s*(.+)$/i);
    if (dm && week) { day = { id: `d${week.days.length + 1}`, title: `Day ${dm[1].trim()} — ${dm[2].trim()}`, exercises: [] }; week.days.push(day); exerciseIndex = 0; continue; }
    if (!day || !/^\s*\|/.test(line) || /^\s*\|\s*[-:]+/.test(line)) continue;
    const cells = line.split('|').slice(1,-1).map(x=>x.trim());
    if (cells.length < 4 || cells[0].toLowerCase() === 'lift') continue;
    const [lift, setsReps, details, weight] = cells;
    if (!lift || !setsReps) continue;
    day.exercises.push({ id: `e${++exerciseIndex}`, lift, setsReps, details, weight });
  }
  return { id: 'blended-bootleg-program', title: 'Blended bootleg-based program', weeks };
}

async function getProgram(env) {
  const object = await env.BUCKET?.get('program.json');
  if (object) return object.json();
  const program = parseMarkdown(DEFAULT_SOURCE);
  await env.BUCKET?.put('program.json', JSON.stringify(program), { httpMetadata: { contentType: 'application/json' } });
  await env.BUCKET?.put('uploads/NEW_PROGRAM_WITH_WEIGHTS.md', DEFAULT_SOURCE, { httpMetadata: { contentType: 'text/markdown' } });
  return program;
}

async function getProgress(env) {
  const object = await env.BUCKET?.get('progress.json');
  return object ? object.json() : { sets: {}, days: {}, weeks: {} };
}

function json(data, status=200) { return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/app' && request.method === 'GET') return json({ program: await getProgram(env), progress: await getProgress(env) });
      if (url.pathname === '/api/progress' && request.method === 'POST') { const progress = await request.json(); await env.BUCKET.put('progress.json', JSON.stringify(progress), { httpMetadata: { contentType: 'application/json' } }); return json({ ok: true }); }
      if (url.pathname === '/api/import' && request.method === 'POST') { const source = await request.text(); const program = parseMarkdown(source); if (!program.weeks.length) return json({ error: 'No Week headings found' }, 400); const progress = { sets: {}, days: {}, weeks: {} }; await env.BUCKET.put('program.json', JSON.stringify(program), { httpMetadata: { contentType: 'application/json' } }); await env.BUCKET.put('progress.json', JSON.stringify(progress), { httpMetadata: { contentType: 'application/json' } }); await env.BUCKET.put('uploads/program-import.md', source, { httpMetadata: { contentType: 'text/markdown' } }); return json({ program, progress }); }
      if (url.pathname === '/styles.css') return new Response(ASSET_CSS, { headers: { 'content-type': 'text/css; charset=utf-8' } });
      if (url.pathname === '/app.js') return new Response(ASSET_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
      if (url.pathname === '/' || url.pathname === '/index.html') return new Response(PAGE_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      return new Response('Not found', { status: 404 });
    } catch (error) { return json({ error: error?.message || 'Server error' }, 500); }
  }
};
