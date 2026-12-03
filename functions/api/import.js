import { parseMarkdown, json } from '../_lib.js';

export async function onRequestPost(context) {
  const source = await context.request.text();
  const program = parseMarkdown(source);
  if (!program.weeks.length) return json({ error:'No Week headings found' }, 400);
  const progress = { sets:{}, days:{}, weeks:{} };
  await context.env.BUCKET.put('program.json', JSON.stringify(program), { httpMetadata:{contentType:'application/json'} });
  await context.env.BUCKET.put('progress.json', JSON.stringify(progress), { httpMetadata:{contentType:'application/json'} });
  await context.env.BUCKET.put('uploads/program-import.md', source, { httpMetadata:{contentType:'text/markdown'} });
  return json({ program, progress });
}
