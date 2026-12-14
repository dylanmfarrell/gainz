const modal = document.getElementById('generator-modal');
const openButton = document.getElementById('generate-program-button');
const estimateButton = document.getElementById('generator-estimate');
const generateButton = document.getElementById('generator-generate');
const activateButton = document.getElementById('generator-activate');
const estimateOutput = document.getElementById('generator-estimate-output');
const previewOutput = document.getElementById('generator-preview');
let estimate = null;
let preview = null;

function apiFetch(path, options) { return window.gainzApiFetch(path, options); }
function settings() {
  return { emphasis: document.getElementById('generator-emphasis').value, durationWeeks: Number(document.getElementById('generator-duration').value) };
}
function currentProgramComplete() {
  const data = window.gainzGetData?.();
  return Boolean(data?.program?.weeks?.length) && data.program.weeks.every(week => week.days.every(day => data.progress?.days?.[`${week.id}::${day.id}`]));
}
function close() { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
function open() {
  if (!currentProgramComplete()) {
    const continueAnyway = window.confirm('The current program is not complete. Do you want to finish it before creating the next program?\n\nChoose OK to return to the current program, or Cancel to continue creating the next program now.');
    if (continueAnyway) return;
  }
  estimate = null;
  preview = null;
  estimateOutput.textContent = 'No estimate yet.';
  previewOutput.innerHTML = '';
  generateButton.disabled = true;
  activateButton.disabled = true;
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
}
function formatTokens(value) { return Number(value || 0).toLocaleString(); }
function renderEstimate() {
  const cost = estimate.estimatedUsd == null ? 'Dollar pricing is not configured on the Worker.' : `Estimated cost: $${estimate.estimatedUsd.toFixed(6)}`;
  estimateOutput.textContent = `${formatTokens(estimate.inputTokens)} input + ${formatTokens(estimate.estimatedOutputTokens)} estimated output = ${formatTokens(estimate.estimatedTotalTokens)} total tokens. ${cost}`;
}
function renderPreview() {
  const weeks = preview.program.weeks || [];
  const exerciseCount = weeks.reduce((total, week) => total + week.days.reduce((dayTotal, day) => dayTotal + day.exercises.length, 0), 0);
  previewOutput.innerHTML = `<div class="generator-preview-title">${preview.program.title}</div><div class="muted">${weeks.length} weeks · ${exerciseCount} exercise prescriptions</div><div class="generator-reasons">${weeks.slice(0, 2).flatMap(week => week.days.slice(0, 2).flatMap(day => day.exercises.slice(0, 2).map(exercise => `<span>${exercise.lift}: ${exercise.setsReps} · ${exercise.weight}</span>`))).join('')}</div>`;
}
async function estimateTokens() {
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
  previewOutput.textContent = 'Generating preview…';
  try {
    const response = await apiFetch('/api/program/next/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(settings()) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Generation failed (${response.status})`);
    preview = body;
    renderPreview();
    activateButton.disabled = false;
  } catch (error) {
    console.error('[frontend][generator] Generation failed', error);
    previewOutput.textContent = error.message || 'Unable to generate a program preview.';
  } finally { generateButton.disabled = false; }
}
async function activate() {
  if (!preview?.program) return;
  activateButton.disabled = true;
  try {
    const response = await apiFetch('/api/program/next/activate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ program: preview.program }) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Activation failed (${response.status})`);
    window.location.reload();
  } catch (error) {
    console.error('[frontend][generator] Activation failed', error);
    previewOutput.textContent = error.message || 'Unable to activate the next program.';
    activateButton.disabled = false;
  }
}
function setAvailability() {
  const data = window.gainzGetData?.();
  const available = Boolean(data?.program?.weeks?.length);
  openButton.disabled = !available;
  openButton.title = available ? 'Create the next training block' : 'Load a program first';
}
openButton.addEventListener('click', open);
document.getElementById('close-generator').addEventListener('click', close);
document.querySelector('[data-close-generator]').addEventListener('click', close);
estimateButton.addEventListener('click', estimateTokens);
generateButton.addEventListener('click', generate);
activateButton.addEventListener('click', activate);
window.GainzGenerator = { open, close, setAvailability };
