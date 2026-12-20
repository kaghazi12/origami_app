/**
 * Shared server-side handler that sends a crease pattern photo to the Gemini API
 * and returns a validated FOLD 1.1 JSON object.
 *
 * Used by both:
 * - Vercel serverless function (`api/trace-crease-pattern.ts`)
 * - Local Vite dev server middleware (`vite.config.ts`)
 *
 * Never import this module from `src/` — it reads the private `GEMINI_API_KEY`.
 */

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_ASSIGNMENTS = new Set(['B', 'M', 'V', 'F', 'U']);
const MAX_DECODED_BYTES = 6 * 1024 * 1024;
const DEFAULT_MODEL = 'gemini-2.5-flash';

export interface TraceRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  notes?: unknown;
}

export interface TraceResult {
  status: number;
  body: Record<string, unknown>;
}

const SYSTEM_PROMPT = `You are an expert origami crease pattern digitizer converting an image into FOLD 1.1 JSON.

Coordinate system:
- Normalize the outer sheet boundary onto [0, 1] x [0, 1] (for a square sheet, corners are [0,0], [1,0], [1,1], [0,1]).
- Use standard math coordinates with y pointing UP: bottom-left is [0,0], top-right is [1,1].
- Use exact clean decimals for symmetric/grid fractions (e.g. 0.5, 0.25, 0.75, 0.333333, 0.666667, 0.125, 0.2, etc.).
- Every crossing between two creases MUST share one vertex at the exact intersection point (split both segments at that intersection). Do not leave crossing edges unsplit.

Edge assignments:
- "B": outer paper boundary edges forming a closed loop around the sheet.
- "M": mountain crease (commonly red, magenta, dash-dot, or solid dark interior crease depending on the diagram).
- "V": valley crease (commonly blue, cyan, or dashed interior crease).
- "F": flat reference crease (light/grey grid line if important for structure).
- "U": unassigned crease (when mountain vs valley cannot be told apart from the image).

Quality rules:
- Output ONLY creases that belong to the origami sheet itself; ignore text labels, borders, watermarks, arrows, or shadows outside the paper.
- Every edge must reference two distinct valid vertex indices (0 <= index < vertices_coords.length).
- Do not output duplicate edges between the same pair of vertices.
- Set edges_assignment to the exact same length as edges_vertices.
- Include a concise file_title describing the pattern if recognizable, otherwise "Traced crease pattern".`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    file_title: { type: 'STRING' },
    file_description: { type: 'STRING' },
    vertices_coords: {
      type: 'ARRAY',
      items: {
        type: 'ARRAY',
        items: { type: 'NUMBER' },
      },
    },
    edges_vertices: {
      type: 'ARRAY',
      items: {
        type: 'ARRAY',
        items: { type: 'INTEGER' },
      },
    },
    edges_assignment: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
        enum: ['B', 'M', 'V', 'F', 'U'],
      },
    },
  },
  required: ['file_title', 'vertices_coords', 'edges_vertices', 'edges_assignment'],
};

function sanitizeFold(raw: unknown): { fold?: Record<string, unknown>; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { error: 'The AI returned an empty response. Try a clearer photo of the crease pattern.' };
  }
  const obj = raw as Record<string, unknown>;
  const rawVerts = obj.vertices_coords;
  const rawEdges = obj.edges_vertices;
  const rawAssign = obj.edges_assignment;

  if (!Array.isArray(rawVerts) || rawVerts.length < 3) {
    return { error: 'Not enough corners were detected in that photo. Try a sharper, flat top-down image.' };
  }
  if (!Array.isArray(rawEdges) || rawEdges.length < 3) {
    return { error: 'Not enough edges were detected in that photo. Try a sharper, higher-contrast image.' };
  }
  if (!Array.isArray(rawAssign) || rawAssign.length !== rawEdges.length) {
    return { error: 'The AI output had mismatched edges and crease assignments. Please try again.' };
  }

  const vertices_coords: [number, number][] = [];
  for (const v of rawVerts) {
    if (!Array.isArray(v) || v.length < 2) {
      return { error: 'The AI returned malformed corner coordinates. Please try again.' };
    }
    const x = Number(v[0]);
    const y = Number(v[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { error: 'The AI returned invalid corner coordinates. Please try again.' };
    }
    vertices_coords.push([x, y]);
  }

  const seen = new Set<string>();
  const edges_vertices: [number, number][] = [];
  const edges_assignment: string[] = [];
  const edges_foldAngle: number[] = [];

  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    const a = String(rawAssign[i] ?? 'U').toUpperCase();
    if (!Array.isArray(e) || e.length < 2) continue;
    const u = Math.trunc(Number(e[0]));
    const v = Math.trunc(Number(e[1]));
    if (!Number.isInteger(u) || !Number.isInteger(v)) continue;
    if (u === v || u < 0 || v < 0 || u >= vertices_coords.length || v >= vertices_coords.length) continue;
    const key = u < v ? `${u}_${v}` : `${v}_${u}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const assignment = ALLOWED_ASSIGNMENTS.has(a) ? a : 'U';
    edges_vertices.push([u, v]);
    edges_assignment.push(assignment);
    edges_foldAngle.push(assignment === 'M' ? -180 : assignment === 'V' ? 180 : 0);
  }

  if (edges_vertices.length < 3) {
    return { error: 'Too few valid edges were extracted from that image. Try cropping closer to the crease pattern.' };
  }

  const title =
    typeof obj.file_title === 'string' && obj.file_title.trim()
      ? obj.file_title.trim().slice(0, 100)
      : 'Traced crease pattern';
  const description =
    typeof obj.file_description === 'string' && obj.file_description.trim()
      ? obj.file_description.trim().slice(0, 400)
      : 'Generated from an uploaded crease pattern photo using Gemini.';

  return {
    fold: {
      file_spec: 1.1,
      file_creator: 'origami-app (AI photo trace)',
      file_title: title,
      file_description: description,
      file_classes: ['singleModel'],
      frame_title: 'Crease pattern',
      frame_classes: ['creasePattern'],
      frame_attributes: ['2D'],
      frame_unit: 'unit',
      vertices_coords,
      edges_vertices,
      edges_assignment,
      edges_foldAngle,
    },
  };
}

export async function traceCreasePattern(
  payload: TraceRequestBody,
  env: Record<string, string | undefined> = process.env,
): Promise<TraceResult> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        error: 'AI conversion is not configured yet. Add GEMINI_API_KEY to .env.local (local dev) or your Vercel environment variables.',
      },
    };
  }

  const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_MIME.has(mimeType)) {
    return {
      status: 400,
      body: { error: 'Unsupported image format. Please upload a PNG, JPEG, WebP, or GIF image.' },
    };
  }

  const rawBase64 = typeof payload.imageBase64 === 'string' ? payload.imageBase64.trim() : '';
  const base64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!base64 || !/^[A-Za-z0-9+/=\r\n]+$/.test(base64)) {
    return { status: 400, body: { error: 'The uploaded image data was empty or invalid.' } };
  }

  const decodedBytes = Math.floor((base64.replace(/[\r\n]/g, '').length * 3) / 4);
  if (decodedBytes > MAX_DECODED_BYTES) {
    return {
      status: 413,
      body: { error: 'That image is too large. Please use a smaller photo (under 6 MB).' },
    };
  }

  const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 300) : '';
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const userText = notes
    ? `Trace this origami crease pattern photo into FOLD 1.1 JSON.\n\nUser note about line colours/style: ${notes}`
    : 'Trace this origami crease pattern photo into FOLD 1.1 JSON.';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [
          {
            role: 'user',
            parts: [
              { text: userText },
              { inline_data: { mime_type: mimeType, data: base64.replace(/[\r\n]/g, '') } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });
  } catch {
    return {
      status: 502,
      body: { error: 'Could not reach the Gemini API. Check your internet connection and try again.' },
    };
  }

  if (!res.ok) {
    if (res.status === 429) {
      return { status: 429, body: { error: 'The Gemini API rate limit was reached. Wait a moment and try again.' } };
    }
    if (res.status === 401 || res.status === 403) {
      return { status: 502, body: { error: 'The configured GEMINI_API_KEY was rejected. Double-check the key in your environment settings.' } };
    }
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson?.error?.message?.slice(0, 200) ?? '';
    } catch {
      /* ignore non-JSON error body */
    }
    return {
      status: 502,
      body: { error: detail ? `AI conversion failed: ${detail}` : `AI conversion failed (HTTP ${res.status}).` },
    };
  }

  let data: {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    return { status: 502, body: { error: 'The Gemini API returned an unreadable response.' } };
  }

  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
  if (!text) {
    return {
      status: 502,
      body: { error: 'The AI did not return a crease pattern for this image. Try a clearer, flatter diagram.' },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      status: 502,
      body: { error: 'The AI output was not valid JSON. Try cropping closer to the pattern or using a simpler photo.' },
    };
  }

  const sanitized = sanitizeFold(parsed);
  if (!sanitized.fold) {
    return { status: 502, body: { error: sanitized.error ?? 'Could not convert that image into a valid .fold file.' } };
  }

  return { status: 200, body: { fold: sanitized.fold, model } };
}
