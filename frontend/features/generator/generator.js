const modal = document.getElementById('generator-modal');
const openButton = document.getElementById('generate-program-button');
const gate = document.getElementById('generator-gate');
const workspace = document.getElementById('generator-workspace');
const programSelector = document.getElementById('generator-program');
const estimateButton = document.getElementById('generator-estimate');
const generateButton = document.getElementById('generator-generate');
const saveButton = document.getElementById('generator-activate');
const estimateOutput = document.getElementById('generator-estimate-output');
const previewOutput = document.getElementById('generator-preview');
let estimate = null;
let preview = null;
let programs = [];

function apiFetch(path, options) { return window.gainzApiFetch(path, options); }
function cookieValue(name) {
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : '';
}
function setCookie(name, value) {
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=31536000; path=/; SameSite=Lax`;
}
function settings() {
  return {
    sourceProgramId: programSelector.value,
    emphasis: document.getElementById('generator-emphasis').value,
    durationWeeks: Number(document.getElementById('generator-duration').value),
  };
}
function currentProgramComplete() {
  const data = window.gainzGetData?.();
  return Boolean(data?.program?.weeks?.length) && data.program.weeks.every((week) => week.days.every((day) => data.progress?.days?.[`${week.id}::${day.id}`]));
}
function close() {
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
}
function resetWorkspace() {
  estimate = null;
  preview = null;
  estimateOutput.textContent = 'No estimate yet.';
  previewOutput.innerHTML = '';
  generateButton.disabled = true;
  saveButton.disabled = true;
}
function showWorkspace() {
  gate.hidden = true;
  workspace.hidden = false;
  loadPrograms();
}
async function open() {
  resetWorkspace();
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  const incomplete = !currentProgramComplete();
  gate.hidden = !incomplete;
  workspace.hidden = incomplete;
  if (!incomplete) await loadPrograms();
}
async function loadPrograms() {
  programSelector.disabled = true;
  programSelector.innerHTML = '<option>Loading programs…</option>';
  try {
    const response = await apiFetch('/api/programs');
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Program list failed (${response.status})`);
    programs = body.programs || [];
    const savedDefault = cookieValue('gainz.defaultProgramId');
    const selected = programs.some((program) => program.id === savedDefault) ? savedDefault : (programs.find((program) => program.current)?.id || programs[0]?.id || '');
    programSelector.innerHTML = programs.map((program) => `<option value="${escapeHtml(program.id)}">${escapeHtml(program.title)}${program.current ? ' (active)' : ''}</option>`).join('');
    programSelector.value = selected;
    if (selected) setCookie('gainz.defaultProgramId', selected);
    programSelector.disabled = false;
  } catch (error) {
    console.error('[frontend][generator] Program list failed', error);
    programSelector.innerHTML = '<option value="">Unable to load programs</option>';
    estimateOutput.textContent = error.message || 'Unable to load programs.';
  }
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])); }
function formatTokens(value) { return Number(value || 0).toLocaleString(); }
function renderEstimate() {
  const cost = estimate.estimatedUsd == null ? 'Dollar pricing is not configured on the Worker.' : `Estimated cost: $${estimate.estimatedUsd.toFixed(6)}`;
  estimateOutput.textContent = `${formatTokens(estimate.inputTokens)} input + ${formatTokens(estimate.estimatedOutputTokens)} estimated output = ${formatTokens(estimate.estimatedTotalTokens)} total tokens. ${cost}`;
}
function renderPreview() {
  const weeks = preview.program.weeks || [];
  const exerciseCount = weeks.reduce((total, week) => total + week.days.reduce((dayTotal, day) => dayTotal + day.exercises.length, 0), 0);
  const examples = weeks.slice(0, 2).flatMap((week) => week.days.slice(0, 2).flatMap((day) => day.exercises.slice(0, 2).map((exercise) => `<span>${escapeHtml(exercise.lift)}: ${escapeHtml(exercise.setsReps)} · ${escapeHtml(exercise.weight)}</span>`))).join('');
  previewOutput.innerHTML = `<div class="generator-preview-title">${escapeHtml(preview.program.title)}</div><div class="muted">${weeks.length} weeks · ${exerciseCount} exercise prescriptions</div><div class="generator-reasons">${examples}</div>`;
}
async function estimateTokens() {
  setCookie('gainz.defaultProgramId', programSelector.value);
  estimateButton.disabled = true;
  estimateOutput.textContent = 'Counting input tokens…';
  try {
    const response = await apiFetch('/api/program/next/estimate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(settings()) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Estimate failed (${response.status})`);
    estimate = body;
    renderEstimate();
    generateButton.disabled = false;
  } catch (error) {
    console.error('[frontend][generator] Token estimate failed', error);
    estimateOutput.textContent = error.message || 'Unable to estimate request size.';
  } finally { estimateButton.disabled = false; }
}
async function generate() {
  generateButton.disabled = true;
  saveButton.disabled = true;
  previewOutput.textContent = 'Generating preview…';
  try {
    const response = await apiFetch('/api/program/next/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(settings()) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Generation failed (${response.status})`);
    preview = body;
    renderPreview();
    saveButton.disabled = false;
  } catch (error) {
    console.error('[frontend][generator] Generation failed', error);
    previewOutput.textContent = error.message || 'Unable to generate a program preview.';
  } finally { generateButton.disabled = false; }
}
async function saveGenerated() {
  if (!preview?.program) return;
  saveButton.disabled = true;
  try {
    const response = await apiFetch('/api/programs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ program: preview.program }) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Save failed (${response.status})`);
    await loadPrograms();
    previewOutput.insertAdjacentHTML('beforeend', '<div class="generator-saved">Saved as a separate program. The active program and progress were not changed.</div>');
  } catch (error) {
    console.error('[frontend][generator] Save failed', error);
    previewOutput.insertAdjacentHTML('beforeend', `<div class="generator-error">${escapeHtml(error.message || 'Unable to save generated program.')}</div>`);
    saveButton.disabled = false;
  }
}
function setAvailability() {
  const data = window.gainzGetData?.();
  const available = Boolean(data?.program?.weeks?.length);
  openButton.disabled = !available;
  openButton.title = available ? 'Create a separate training program' : 'Load a program first';
}
openButton.addEventListener('click', open);
document.getElementById('close-generator').addEventListener('click', close);
document.querySelector('[data-close-generator]').addEventListener('click', close);
document.getElementById('generator-finish-current').addEventListener('click', close);
document.getElementById('generator-continue').addEventListener('click', showWorkspace);
programSelector.addEventListener('change', () => { setCookie('gainz.defaultProgramId', programSelector.value); resetWorkspace(); });
estimateButton.addEventListener('click', estimateTokens);
generateButton.addEventListener('click', generate);
saveButton.addEventListener('click', saveGenerated);
window.GainzGenerator = { open, close, setAvailability };
