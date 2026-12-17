// Gemini photoreal pass: turns a 3D render into a realistic photo of the same garage.
// Server-side only (needs GEMINI_API_KEY). The floor plan is never sent here.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3-pro-image';

export const PROMPT =
  'Transform this 3D configurator viewport into a photorealistic architectural photograph of a luxury private car garage. ' +
  'STRICT CONSTRAINTS: ' +
  '1. REMOVE UI: Completely remove all on-screen interface overlays, buttons, text labels, interface logos, watermarks, menus and control panels, ' +
  'seamlessly filling in the background geometry behind them. Keep any branding, artwork or posters that are part of the room itself exactly as shown, ' +
  'and do not invent or rewrite any text. ' +
  '2. GEOMETRY & OBJECT LOCK: Maintain the exact camera angle, perspective, framing, room dimensions, ceiling height, architectural layout, ' +
  'lighting positions, and placement of all vehicles and furniture. Keep every vehicle the same make, model and color. ' +
  'Do NOT add, remove, resize or reposition any cars, lifts, stairs, mezzanine, railings, doors, artwork or props. No people. ' +
  '3. MATERIAL & LIGHTING UPGRADE: Replace flat 3D viewport shaders with the real-world physical version of each material shown, ' +
  'keeping the colors and finishes the customer selected. For example: authentic textured poured concrete with subtle imperfections, ' +
  'realistic matte black metal beams and slatted walls, glossy automotive clear-coat paint with accurate reflections, ' +
  'and polished epoxy-sealed concrete flooring. ' +
  '4. PHOTOGRAPHIC REALISM: Render with global illumination, natural bounce light, soft contact shadows beneath tires and structural posts, ' +
  'and realistic light bloom from the linear LED fixtures. Shot on a full-frame architectural camera with a 24mm tilt-shift lens, ' +
  'crisp focus, natural dynamic range.';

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
