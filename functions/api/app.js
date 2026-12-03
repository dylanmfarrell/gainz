import { getProgram, getProgress, json } from '../_lib.js';

export async function onRequestGet(context) {
  return json({ program: await getProgram(context.env), progress: await getProgress(context.env) });
}
