const API_BASE_URL = '__BACKEND_URL__'.replace(/\/$/, '');
const apiUrl = path => `${API_BASE_URL}${path}`;
async function apiFetch(path, options = {}) {
  const url = apiUrl(path);
  const method = options.method || 'GET';
  console.info('[frontend] API request', { method, path, url });
  try {
    const response = await fetch(url, options);
    console.info('[frontend] API response', { method, path, status: response.status, ok: response.ok });
    if (!response.ok) {
      const body = await response.clone().text();
      console.error('[frontend] API error response', { method, path, status: response.status, body });
    }
    return response;
  } catch (error) {
    console.error('[frontend] API request failed', { method, path, url, error });
    throw error;
  }
}
const app = document.getElementById('app');
const toast = document.getElementById('toast');
const connectionStatus = document.getElementById('connection-status');
const startDateLabel = document.getElementById('start-date');
const settingsButton = document.getElementById('settings-button');
const settingsMenu = document.getElementById('settings-menu');
let data = { program:null, progress:{sets:{},days:{},weeks:{}} };
let view = 'today';
const localDateIso = () => { const date = new Date(); const offset = date.getTimezoneOffset(); return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10); };
const formatDate = value => { if (!value) return '—'; const date = new Date(`${value}T00:00:00`); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year:'numeric', month:'short', day:'numeric' }); };
window.gainzApiFetch = apiFetch;
window.gainzGetData = () => data;
window.gainzLocalDateIso = localDateIso;
function weightForSet(exercise, setIndex) {
  const weights = String(exercise.weight || '').split(',').map(weight => weight.trim()).filter(Boolean);
  if (!weights.length) return '';
  let cursor = 0;
  const reps = String(exercise.setsReps || '').split(',').map(chunk => { const match = chunk.trim().match(/(\d+)x/i); return match ? Number(match[1]) : 1; });
  for (let group = 0; group < reps.length; group++) {
    if (setIndex < cursor + reps[group]) return weights[group] || weights[weights.length - 1];
    cursor += reps[group];
  }
  return weights[weights.length - 1];
}
function repsForSet(exercise, setIndex) {
  const groups = String(exercise.setsReps || '').split(',').map(chunk => {
    const match = chunk.trim().match(/(\d+)x(\d+)/i);
    return match ? {sets:Number(match[1]), reps:Number(match[2])} : {sets:1, reps:1};
  });
  let cursor = 0;
  for (const group of groups) {
    if (setIndex < cursor + group.sets) return String(group.reps);
    cursor += group.sets;
  }
  return String(groups[groups.length - 1]?.reps || 1);
}
function numericWeight(value) {
  const text = String(value || '');
  if (!text || /\bBW\b/i.test(text)) return null;
  const range = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/i);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const match = text.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
function exerciseProgression(exercise) {
  const chunks = String(exercise.setsReps || '').split(',').map(chunk => chunk.trim());
  const groups = chunks.map(chunk => { const match = chunk.match(/(\d+)x(\d+)/i); return match ? {sets:Number(match[1]), reps:Number(match[2])} : {sets:1, reps:1}; });
  const weightGroups = String(exercise.weight || '').split(',').map(weight => weight.trim());
  const weights = chunks.map((_, index) => numericWeight(weightGroups[index] || weightGroups[weightGroups.length - 1]));
  const candidates = weights.map((weight, index) => weight == null ? null : { value:weight, label:`${groups[index].sets}x${groups[index].reps}` }).filter(Boolean);
  if (!candidates.length) return null;
  const topWeight = Math.max(...candidates.map(candidate => candidate.value));
  return { value:topWeight, label:candidates.filter(candidate => candidate.value === topWeight).map(candidate => candidate.label).join(' / ') };
}
function exerciseLogged(week, day, exercise) {
  return Array.from({length:setCount(exercise.setsReps)},(_,index)=>data.progress.sets[key(week.id,day.id,exercise.id,index)]).some(Boolean);
}
function metricSeries(lift) {
  return data.program.weeks.map(week => {
    const matches = week.days.flatMap(day => day.exercises.filter(exercise => exercise.lift === lift).map(exercise => ({exercise, day})));
    const metrics = matches.map(match => ({...exerciseProgression(match.exercise), actual:exerciseLogged(week,match.day,match.exercise)})).filter(point => point.value != null);
    if (!metrics.length) return {week:week.number, value:null, actual:false, label:''};
    const top = Math.max(...metrics.map(point => point.value));
    const topMetrics = metrics.filter(point => point.value === top);
    return {week:week.number, value:top, actual:metrics.some(point => point.actual), label:topMetrics.map(point => point.label).join(' / ')};
  });
}
function metricChart(points) {
  const usable = points.filter(point => point.value != null);
  if (!usable.length) return '<div class="empty">No numeric weight data available for this lift.</div>';
  const width=560, height=250, left=46, right=16, top=18, bottom=38, plotWidth=width-left-right, plotHeight=height-top-bottom;
  const values=usable.map(point=>point.value), min=Math.min(...values), max=Math.max(...values), range=max===min?Math.max(1,max*.1):max-min;
  const low=min-(range*.1), high=max+(range*.1);
  const xStep=plotWidth/Math.max(1,points.length-1), coordinate=(point,index)=>({x:left+(index*xStep),y:top+((high-point.value)/(high-low))*plotHeight});
  const mapped=points.map((point,index)=>point.value==null?null:{...point,...coordinate(point,index)});
  const actual=mapped.filter(Boolean).filter(point=>point.actual), lastActual=actual.length?mapped.indexOf(actual[actual.length-1]):-1;
  const projected=mapped.filter((point,index)=>point&&(!point.actual||index>=lastActual));
  const polyline=series=>series.map(point=>`${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const grid=[0,1,2,3].map(index=>{const y=top+index*(plotHeight/3);const value=high-index*((high-low)/3);return `<line class="metric-grid" x1="${left}" x2="${width-right}" y1="${y}" y2="${y}"/><text class="metric-axis" x="4" y="${y+4}">${Math.round(value)}</text>`;}).join('');
  const labels=points.map((point,index)=>{const x=left+(index*xStep);return `<text class="metric-axis" text-anchor="middle" x="${x}" y="${height-10}">W${point.week}</text>`;}).join('');
  const actualLine=actual.length>1?`<polyline class="metric-line" points="${polyline(actual)}"/>`:'';
  const projectedLine=projected.length>1?`<polyline class="metric-line projected" points="${polyline(projected)}"/>`:'';
  const circles=mapped.filter(Boolean).map(point=>`<circle class="metric-point" cx="${point.x}" cy="${point.y}" r="4"><title>Week ${point.week}: ${point.value.toFixed(1)} lb · ${esc(point.label)} · ${point.actual?'actual':'projected'}</title></circle><text class="metric-axis" text-anchor="middle" x="${point.x}" y="${Math.max(12,point.y-9)}">${esc(point.label)}</text>`).join('');
  return `<svg class="metric-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Lift progression chart">${grid}${actualLine}${projectedLine}${circles}${labels}</svg>`;
}
function renderMetrics(){
  if(!data.program){renderToday();return;}
  const lifts=[...new Set(data.program.weeks.flatMap(week=>week.days.flatMap(day=>day.exercises.map(exercise=>exercise.lift))))].sort((a,b)=>a.localeCompare(b));
  app.innerHTML='<div class="card"><div class="eyebrow">Progression</div><h2>Lift metrics</h2><p class="muted" style="margin-top:7px">Planned weight is treated as actual weight. Solid lines show completed weeks; dotted lines show projected weeks. Each point is the heaviest working weight, labeled with its sets and reps.</p><div class="metric-legend"><span><i class="legend-line"></i>Actual</span><span><i class="legend-line dotted"></i>Projected</span></div></div><div class="metrics-list" style="margin-top:16px">'+lifts.map(lift=>'<article class="metric-card"><h3>'+esc(lift)+'</h3><div class="metric-subtitle">Heaviest working weight · point labels show sets × reps</div>'+metricChart(metricSeries(lift))+'</article>').join('')+'</div>';
}
function updateStartDate() { startDateLabel.textContent = formatDate(data.program?.startDate); }
function openSettings() { settingsMenu.hidden = !settingsMenu.hidden; settingsButton.setAttribute('aria-expanded', String(!settingsMenu.hidden)); }
function closeSettings() { settingsMenu.hidden = true; settingsButton.setAttribute('aria-expanded', 'false'); }
function setConnectionStatus(state, label, title) {
  connectionStatus.className = `connection-status ${state}`;
  connectionStatus.title = title;
  connectionStatus.querySelector('.connection-label').textContent = label;
}
async function checkHealth() {
  try {
    const response = await apiFetch('/api/health');
    const health = await response.json();
    if (health.ok && health.r2?.ok) setConnectionStatus('connected', 'API · R2 connected', 'API and R2 are connected');
    else if (health.api?.ok && !health.r2?.ok) setConnectionStatus('degraded', 'API connected · R2 unavailable', 'The API is reachable but R2 is unavailable');
    else setConnectionStatus('offline', 'API unavailable', 'The API health check failed');
    console.info('[frontend] Health check result', health);
  } catch (error) {
    setConnectionStatus('offline', 'API unavailable', 'Could not reach the API health check');
    console.error('[frontend] Health check failed', error);
  }
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key = (...parts) => parts.join('::');
const setCount = value => {
  let total = 0;
  for (const chunk of String(value || '').split(',')) {
    const m = chunk.trim().match(/(\d+)x/i);
    total += m ? Number(m[1]) : (/^\d+$/.test(chunk.trim()) ? 1 : 0);
  }
  return total || 1;
};
function allDays(){ return (data.program?.weeks || []).flatMap(w => w.days.map(d => ({...d,week:w}))); }
function dayStatus(w,d){
  const k=key(w.id,d.id);
  if(data.progress.days[k]) return 'complete';
  const done=d.exercises.reduce((n,e)=>n+Array.from({length:setCount(e.setsReps)},(_,i)=>data.progress.sets[key(w.id,d.id,e.id,i)]?1:0).reduce((a,b)=>a+b,0),0);
  return done ? 'progress' : 'not-started';
}
function weekStatus(w){ const statuses=w.days.map(d=>dayStatus(w,d)); return statuses.every(s=>s==='complete') ? 'complete' : statuses.some(s=>s!=='not-started') ? 'progress' : 'not-started'; }
function current(){ const days=allDays(); return days.find(x=>dayStatus(x.week,x)!=='complete') || days[days.length-1]; }
function statusBadge(status){ const label=status==='not-started'?'Not started':status==='progress'?'In progress':'Complete'; return '<span class="badge '+status+'">'+label+'</span>'; }
function progressForDay(w,d){ let total=0,done=0; d.exercises.forEach(e=>{const n=setCount(e.setsReps); total+=n; for(let i=0;i<n;i++) if(data.progress.sets[key(w.id,d.id,e.id,i)]) done++;}); return {total,done}; }
function renderToday(){
  if(!data.program) { app.innerHTML='<div class="empty"><h2>No program loaded</h2><p>Choose the standardized <code>NEW_PROGRAM_WITH_WEIGHTS.md</code> file above to load the program.</p></div>'; return; }
  const c=current(), p=progressForDay(c.week,c), pct=p.total?Math.round(p.done/p.total*100):0, complete=dayStatus(c.week,c)==='complete';
  app.innerHTML='<div class="hero"><div class="card"><div class="eyebrow">Current day</div><h2>Week '+esc(c.week.number)+' · '+esc(c.title)+'</h2><div class="status-line"><span class="dot '+(complete?'complete':p.done?'progress':'')+'"></span>'+statusBadge(complete?'complete':p.done?'progress':'not-started')+' <span>'+p.done+' of '+p.total+' sets checked</span></div><div class="progress-bar"><div class="progress-fill" style="width:'+pct+'%"></div></div></div><div class="card"><div class="eyebrow">Block progress</div><div class="stat">'+data.program.weeks.filter(w=>weekStatus(w)==='complete').length+' / '+data.program.weeks.length+'</div><div class="muted">weeks complete</div></div></div><div class="day-heading"><div><div class="eyebrow">Session details</div><h2>'+esc(c.title)+'</h2></div><button class="button" id="complete-day" '+(complete?'disabled':'')+'>'+ (complete?'Day complete':'Mark day complete') +'</button></div><div class="exercise-list">'+c.exercises.map(e=>{const n=setCount(e.setsReps); return '<article class="exercise"><div class="exercise-top"><div><h3>'+esc(e.lift)+'</h3><div class="exercise-meta"><span>'+esc(e.setsReps)+'</span><span>'+esc(e.details)+'</span></div></div><div class="weight">'+esc(e.weight)+'</div></div><div class="sets">'+Array.from({length:n},(_,i)=>{const checked=!!data.progress.sets[key(c.week.id,c.id,e.id,i)]; const weight=weightForSet(e,i); const reps=repsForSet(e,i); return '<label class="set '+(checked?'done':'')+'"><input type="checkbox" data-set="'+esc(key(c.week.id,c.id,e.id,i))+'" '+(checked?'checked':'')+' /> Set '+(i+1)+' · '+esc(reps)+' reps'+(weight?' · '+esc(weight):'')+'</label>';}).join('')+'</div></article>';}).join('')+'</div>';
  document.querySelectorAll('[data-set]').forEach(el=>el.addEventListener('change', async e=>{data.progress.sets[e.target.dataset.set]=e.target.checked; await save(); render();}));
  document.getElementById('complete-day').addEventListener('click', async()=>{data.progress.days[key(c.week.id,c.id)]=true; c.exercises.forEach(e=>{for(let i=0;i<setCount(e.setsReps);i++) data.progress.sets[key(c.week.id,c.id,e.id,i)]=true;}); if(c.week.days.every(d=>data.progress.days[key(c.week.id,d.id)])) data.progress.weeks[c.week.id]=true; await save(); render();});
}
function openDayModal(week, day) {
  const modal = document.getElementById('day-modal');
  const content = document.getElementById('day-modal-content');
  content.innerHTML='<div class="eyebrow">Week '+esc(week.number)+'</div><h2 id="day-modal-title">'+esc(day.title)+'</h2><div class="modal-exercises">'+day.exercises.map(exercise=>'<article class="modal-exercise"><div class="modal-exercise-head"><strong>'+esc(exercise.lift)+'</strong><span class="weight">'+esc(exercise.weight)+'</span></div><div class="modal-sets">'+esc(exercise.setsReps)+' · '+esc(exercise.details)+'</div></article>').join('')+'</div>';
  modal.hidden=false;
  modal.setAttribute('aria-hidden','false');
  document.getElementById('close-day-modal').focus();
}
function closeDayModal() { const modal=document.getElementById('day-modal'); modal.hidden=true; modal.setAttribute('aria-hidden','true'); }
function renderList(){
  if(!data.program){renderToday();return;}
  app.innerHTML='<div class="card"><div class="eyebrow">Program map</div><h2>Weeks and days</h2><p class="muted" style="margin-top:7px">Select any day to preview its exercises. The next incomplete day is highlighted.</p></div><div class="list" style="margin-top:16px">'+data.program.weeks.map(w=>'<section class="week"><div class="week-head"><strong>Week '+esc(w.number)+'</strong>'+statusBadge(weekStatus(w))+'</div>'+w.days.map(d=>{const c=current(); const is=c?.id===d.id&&c?.week.id===w.id; return '<div class="day-row '+(is?'current':'')+'" data-preview-week="'+esc(w.id)+'" data-preview-day="'+esc(d.id)+'" role="button" tabindex="0"><div><strong>'+esc(d.title)+'</strong><div class="muted">'+progressForDay(w,d).done+' / '+progressForDay(w,d).total+' sets · View details</div></div>'+statusBadge(dayStatus(w,d))+'</div>';}).join('')+'</section>').join('')+'</div>';
  document.querySelectorAll('[data-preview-day]').forEach(row=>{const show=()=>{const week=data.program.weeks.find(w=>w.id===row.dataset.previewWeek);const day=week?.days.find(d=>d.id===row.dataset.previewDay);if(week&&day)openDayModal(week,day);};row.addEventListener('click',show);row.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();show();}});});
}
function render(){updateStartDate();document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===view)); view==='today'?renderToday():view==='list'?renderList():renderMetrics(); window.GainzGenerator?.setAvailability?.();}
async function save(){try{const r=await apiFetch('/api/progress',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data.progress)}); if(!r.ok) flash('Could not save progress');}catch{flash('Could not connect to the API');}}
function flash(message){toast.textContent=message;toast.style.display='block';setTimeout(()=>toast.style.display='none',2200);}
settingsButton.addEventListener('click', openSettings);
document.addEventListener('click', event=>{if(!event.target.closest('.settings'))closeSettings();});
document.getElementById('close-day-modal').addEventListener('click', closeDayModal);
document.querySelector('[data-close-modal]').addEventListener('click', closeDayModal);
document.addEventListener('keydown', event=>{if(event.key==='Escape'){closeSettings();closeDayModal();}});
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{view=t.dataset.view;render();}));
checkHealth();
setInterval(checkHealth, 30000);
document.getElementById('file-input').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const text=await f.text();try{const r=await apiFetch('/api/import',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:text,startDate:localDateIso()})});if(!r.ok){flash('Import failed');return;}data=await r.json();closeSettings();view='today';render();flash('Program loaded and saved');}catch{flash('Could not connect to the API');}});
apiFetch('/api/app').then(r=>{if(!r.ok)throw new Error(`API returned ${r.status}`);return r.json();}).then(x=>{data=x;render();}).catch(error=>{console.error('[frontend] Initial app load failed', error);app.innerHTML='<div class="empty">Unable to load saved program data. Open the browser console for details.</div>';});
