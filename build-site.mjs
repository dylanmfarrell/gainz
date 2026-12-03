import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const source = await readFile(resolve(root, 'worker/index.js'), 'utf8');
const program = JSON.stringify(await readFile(resolve(root, 'NEW_PROGRAM_WITH_WEIGHTS.md'), 'utf8'));
const css = JSON.stringify(await readFile(resolve(root, 'public/styles.css'), 'utf8'));
const js = JSON.stringify(await readFile(resolve(root, 'public/app.js'), 'utf8'));
const built = source.replace('__DEFAULT_PROGRAM_SOURCE__', program).replace('__DEFAULT_CSS__', css).replace('__DEFAULT_JS__', js);
await writeFile(resolve(root, 'functions/_generated.js'), `export const DEFAULT_SOURCE = ${program};\n`);
await mkdir(resolve(root, 'dist/server'), { recursive: true });
await mkdir(resolve(root, 'dist/.openai'), { recursive: true });
await writeFile(resolve(root, 'dist/server/index.js'), built);
await cp(resolve(root, 'public/index.html'), resolve(root, 'dist/index.html'));
await cp(resolve(root, 'public/styles.css'), resolve(root, 'dist/styles.css'));
await cp(resolve(root, 'public/app.js'), resolve(root, 'dist/app.js'));
await cp(resolve(root, '.openai/hosting.json'), resolve(root, 'dist/.openai/hosting.json'));
console.log('Built dist/server/index.js with embedded default program source.');
