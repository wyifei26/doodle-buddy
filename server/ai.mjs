import { Problem, text } from './store.mjs';

export { components } from '../src/components.js';

export async function openAI(path, body) {
  try {
    const response = await fetch(`https://api.openai.com/v1/${path}`, {
      method: 'POST', headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(100000),
    });
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } catch {
    throw new Problem(502, 'Online AI is unavailable. Try again or use the offline tools.');
  }
}

export async function responseText(instructions, input) {
  const data = await openAI('responses', { model: process.env.OPENAI_TEXT_MODEL || 'gpt-4.1-mini', store: false, instructions, input });
  const result = data.output?.flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n');
  if (!result) throw new Problem(502, 'Online AI returned an empty response. Try again or use the offline tools.');
  return result;
}

export async function onlineComponents(idea, detail, age) {
  const answer = await responseText('Break this child’s drawing idea into separate stickers. Return only a JSON array with up to three short English subject descriptions. Keep colors and features such as rainbow wings attached to their subject. For unsuitable content return an empty array.', JSON.stringify({ idea, detail, age }));
  let names;
  try { names = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { names = null; }
  if (!Array.isArray(names) || !names.length || names.length > 3 || names.some(name => !text(name, 70))) throw new Problem(422, 'No suitable stickers found. Try another idea.');
  return Promise.all(names.map(async (value) => {
    const name = text(value, 70);
    const result = await openAI('images/generations', { model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1.5', prompt: `A hand-drawn cartoon sticker for a child: ${name}. One complete centered subject on a transparent background. No text, scenery or ground.`, background: 'transparent', output_format: 'png', size: '1024x1024', quality: 'low', n: 1 });
    const bytes = Buffer.from(result.data?.[0]?.b64_json || '', 'base64');
    if (bytes.length < 24 || bytes.length > 8 * 1024 * 1024 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Problem(502, 'Online AI did not return a usable transparent sticker.');
    return { name, bytes };
  }));
}
