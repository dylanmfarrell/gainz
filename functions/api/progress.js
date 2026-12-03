import { json } from '../_lib.js';

export async function onRequestPost(context) {
  const progress = await context.request.json();
  await context.env.BUCKET.put('progress.json', JSON.stringify(progress), { httpMetadata:{contentType:'application/json'} });
  return json({ ok:true });
}
