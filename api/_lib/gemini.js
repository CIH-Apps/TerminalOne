// Gemini photoreal pass: turns a 3D render into a realistic photo of the same garage.
// Server-side only (needs GEMINI_API_KEY). The floor plan is never sent here.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3-pro-image';

export const PROMPT =
  'Transform this 3D rendering into a photorealistic architectural photograph of a luxury private car garage, ' +
  'shot by a professional real estate photographer for a luxury magazine. ' +
  'STRICT RULES: keep the exact camera angle, framing, room proportions, ceiling height, and every object\'s size and position. ' +
  'Keep the staircase, mezzanine, railings, walls, wall finishes, ceiling, lights, LED strips, doors, and floor exactly as shown. ' +
  'Keep every vehicle: same make and model, same color, same position. ' +
  'Do not add, remove, resize, or move any architectural element, window, door, or vehicle. ' +
  'Tasteful lifestyle styling of existing furniture, bar and shelves is allowed (bottles, glassware, books, small decor), but no people. ' +
  'Keep all text and logos in artwork and posters exactly as they are; do not invent or rewrite any text. ' +
  'Improve realism only: physically accurate lighting and soft shadows, accurate reflections on polished concrete and car paint, ' +
  'authentic material textures (concrete, wood, brushed metal, glass, leather), natural lens rendering and refined color grading.';

// Find the first image in any of the response shapes the API has used.
function pickImage(j) {
  if (j?.output_image?.data) return j.output_image.data;
  for (const s of j?.steps || []) for (const c of s?.content || []) if (c?.type === 'image' && c.data) return c.data;
  for (const o of j?.outputs || []) if (o?.type === 'image' && o.data) return o.data;
  for (const cand of j?.candidates || []) for (const p of cand?.content?.parts || []) {
    const d = p.inlineData || p.inline_data; if (d?.data) return d.data;
  }
  return null;
}

// image: Uint8Array/Buffer (JPEG). Returns a Buffer (JPEG or PNG) or throws.
export async function photoreal(image, { prompt = PROMPT, size = '2K', signal } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const data = Buffer.from(image).toString('base64');
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };

  // Current API: Interactions.
  let r = await fetch(`${BASE}/interactions`, {
    method: 'POST', headers, signal,
    body: JSON.stringify({
      model: MODEL,
      input: [{ type: 'text', text: prompt }, { type: 'image', mime_type: 'image/jpeg', data }],
      response_format: { type: 'image', mime_type: 'image/jpeg', image_size: size },
    }),
  });
  let j = await r.json().catch(() => ({}));
  let out = r.ok ? pickImage(j) : null;

  // Fallback: the older generateContent endpoint.
  if (!out) {
    const first = r.ok ? 'no image in response' : `${r.status} ${j?.error?.message || ''}`.trim();
    r = await fetch(`${BASE}/models/${MODEL}:generateContent`, {
      method: 'POST', headers, signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data } }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { imageSize: size } },
      }),
    });
    j = await r.json().catch(() => ({}));
    out = r.ok ? pickImage(j) : null;
    if (!out) throw new Error(`Gemini failed (interactions: ${first}; generateContent: ${r.status} ${j?.error?.message || 'no image'})`);
  }
  return Buffer.from(out, 'base64');
}
