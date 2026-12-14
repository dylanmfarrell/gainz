import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const frontend = resolve(root, 'frontend');
const frontendDist = resolve(frontend, 'dist');
const workerDist = resolve(root, 'worker/dist');
const program = JSON.stringify(await readFile(resolve(root, 'docs/NEW_PROGRAM_WITH_WEIGHTS.md'), 'utf8'));
const worker = await readFile(resolve(root, 'worker/index.js'), 'utf8');
const frontendApp = await readFile(resolve(frontend, 'app.js'), 'utf8');

function readEnvValue(source, key) {
  const line = source.split(/\r?\n/).find((entry) => new RegExp(`^\\s*${key}\\s*=`).test(entry));
  return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '') : '';
}

const envFile = await readFile(resolve(frontend, '.env'), 'utf8').catch(() => '');
const useCloudflareConfig = process.argv.includes('--cloudflare');
const backendUrl = process.env.BACKEND_URL || readEnvValue(envFile, 'BACKEND_URL');
if (useCloudflareConfig && !process.env.BACKEND_URL) {
  throw new Error('BACKEND_URL must be set in the environment for a Cloudflare Pages build. Static Pages apps do not support runtime variables.');
}

await mkdir(frontendDist, { recursive: true });
await mkdir(workerDist, { recursive: true });
await cp(resolve(frontend, 'index.html'), resolve(frontendDist, 'index.html'));
await cp(resolve(frontend, 'styles.css'), resolve(frontendDist, 'styles.css'));
await cp(resolve(frontend, 'features/generator'), resolve(frontendDist, 'features/generator'), { recursive: true });
await writeFile(resolve(frontendDist, 'app.js'), frontendApp.replace('__BACKEND_URL__', () => backendUrl));
await cp(resolve(root, 'worker/features/generator'), resolve(workerDist, 'features/generator'), { recursive: true });
await writeFile(resolve(workerDist, 'index.js'), worker.replace('__DEFAULT_PROGRAM_SOURCE__', () => program));

console.log(`Built frontend assets in frontend/dist/ and Worker in worker/dist/ with backend URL ${backendUrl || '(same origin)'}.`);
