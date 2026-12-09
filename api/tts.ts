import { GoogleGenAI } from '@google/genai';

export const DEFAULT_TTS_MODEL_FALLBACK_ORDER = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-2.5-flash-preview-tts',
] as const;

type AllowedTtsModel = (typeof DEFAULT_TTS_MODEL_FALLBACK_ORDER)[number];

const ALLOWED_MODELS = new Set<string>(DEFAULT_TTS_MODEL_FALLBACK_ORDER);

const ALLOWED_VOICES = new Set<string>([
  'Charon',
  'Kore',
  'Puck',
  'Fenrir',
  'Zephyr',
  'Aoede',
  'Orus',
  'Leda',
  'Sulafat',
  'Enceladus',
  'Iapetus',
  'Algieba',
  'Alnilam',
  'Gacrux',
  'Autonoe',
  'Callirrhoe',
  'Umbriel',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Schedar',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
]);

const MAX_SCRIPT_CHUNK_CHARS = 6000;
const MAX_STYLE_INSTRUCTION_CHARS = 500;

interface SpeakerEntry {
  name?: string;
  voice?: string;
}

interface SpeakerConfigPayload {
  mode?: 'single' | 'dialogue';
  speakerA?: SpeakerEntry;
  speakerB?: SpeakerEntry;
}

interface TtsRequestBody {
  scriptChunk?: string;
  text?: string;
  voice?: string;
  styleInstruction?: string;
  speakerConfig?: SpeakerConfigPayload;
  modelFallbackList?: string[];
}

interface DialogueTurn {
  speaker: 'Speaker A' | 'Speaker B';
  text: string;
}

export interface ServerlessRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ServerlessResponse {
  setHeader(name: string, value: string | string[]): unknown;
  status(code: number): ServerlessResponse;
  json(payload: unknown): unknown;
}

let cachedTtsClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getServerTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in your Vercel Project Environment Variables (or Settings > Secrets in preview).'
      ),
      { status: 500 }
    );
  }

  if (!cachedTtsClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  return cachedTtsClient;
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? '';
  return typeof value === 'string' ? value : '';
}

function verifySameOrigin(req: ServerlessRequest): boolean {
  const originHeader = getHeaderString(req.headers, 'origin').trim();
  const refererHeader = getHeaderString(req.headers, 'referer').trim();
  const sourceHeader = originHeader || refererHeader;

  // Non-browser health checks / server-to-server calls with neither Origin nor Referer
  // are only blocked if cross-origin headers are explicitly mismatched.
  if (!sourceHeader) return true;

  let sourceHost = '';
  try {
    sourceHost = new URL(sourceHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  const forwardedHost = getHeaderString(req.headers, 'x-forwarded-host');
  const host = getHeaderString(req.headers, 'host');

  for (const raw of `${forwardedHost},${host}`.split(',')) {
    const cleaned = raw.trim().toLowerCase();
    if (cleaned) allowedHosts.add(cleaned);
  }

  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.trim().toLowerCase());
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowedHosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().toLowerCase());
  }

  if (allowedHosts.size === 0) return false;
  return allowedHosts.has(sourceHost);
}

function parseBody(rawBody: unknown): TtsRequestBody | null {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' ? (parsed as TtsRequestBody) : null;
    } catch {
      return null;
    }
  }
  if (typeof rawBody === 'object') {
    return rawBody as TtsRequestBody;
  }
  return null;
}

function validateVoice(value: unknown, fallback: string): string | null {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return ALLOWED_VOICES.has(trimmed) ? trimmed : null;
}

function resolveModelFallbackList(requested: unknown): AllowedTtsModel[] | null {
  if (requested === undefined || requested === null) {
    return [...DEFAULT_TTS_MODEL_FALLBACK_ORDER];
  }
  if (!Array.isArray(requested) || requested.length === 0 || requested.length > 5) {
    return null;
  }

  const validated: AllowedTtsModel[] = [];
  for (const item of requested) {
    if (typeof item !== 'string' || !ALLOWED_MODELS.has(item.trim())) {
      return null;
    }
    const model = item.trim() as AllowedTtsModel;
    if (!validated.includes(model)) {
      validated.push(model);
    }
  }

  return validated.length > 0 ? validated : null;
}

function parseDialogueTurns(rawText: string): DialogueTurn[] {
  const lines = rawText.split(/\r?\n/);
  const turns: DialogueTurn[] = [];
  let activeSpeaker: 'Speaker A' | 'Speaker B' = 'Speaker A';

  const speakerRegex = /^\s*(Speaker\s*A|Speaker\s*B|A|B)\s*:\s*(.*)$/i;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const match = trimmed.match(speakerRegex);
    if (match) {
      const label = match[1].toUpperCase();
      activeSpeaker = label.endsWith('B') ? 'Speaker B' : 'Speaker A';
      const content = match[2].trim();
      if (content) {
        if (turns.length > 0 && turns[turns.length - 1].speaker === activeSpeaker) {
          turns[turns.length - 1].text += ` ${content}`;
        } else {
          turns.push({ speaker: activeSpeaker, text: content });
        }
      }
    } else {
      if (turns.length > 0 && turns[turns.length - 1].speaker === activeSpeaker) {
        turns[turns.length - 1].text += ` ${trimmed}`;
      } else {
        turns.push({ speaker: activeSpeaker, text: trimmed });
      }
    }
  }

  return turns;
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as Record<string, unknown>;
  const status = Number(record.status ?? record.statusCode ?? record.code);
  if (status === 429) return true;

  const message = String(record.message ?? '').toLowerCase();
  return (
    message.includes('429') ||
    message.includes('resource_exhausted') ||
    message.includes('rate limit') ||
    message.includes('quota') ||
    message.includes('too many requests')
  );
}

function extractSafeError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const rawStatus = Number(record.status ?? record.statusCode ?? record.code);
    const status =
      Number.isFinite(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    const rawMessage = typeof record.message === 'string' ? record.message.trim() : '';

    if (status === 400 || status === 403 || status === 429 || status === 502) {
      return {
        status,
        message: rawMessage || 'Gemini TTS synthesis failed.',
      };
    }

    if (rawMessage.includes('GEMINI_API_KEY')) {
      return { status: 500, message: rawMessage };
    }

    return {
      status,
      message: rawMessage
        ? rawMessage.slice(0, 320)
        : 'Gemini TTS synthesis failed due to an upstream error.',
    };
  }
  return { status: 500, message: 'Unexpected server error during TTS synthesis.' };
}

async function synthesizeWithModel(
  ttsAi: GoogleGenAI,
  model: AllowedTtsModel,
  params: {
    scriptChunk: string;
    mode: 'single' | 'dialogue';
    voice: string;
    speakerAVoice: string;
    speakerBVoice: string;
    styleInstruction: string;
  }
): Promise<{ audioBase64: string; mimeType: string }> {
  const isV38Model = model === 'gemini-3.8-flash-tts' || model === 'gemini-3.8-flash-lite-tts';
  const style = params.styleInstruction;

  let contents: unknown;
  let speechConfig: Record<string, unknown>;

  if (params.mode === 'dialogue') {
    const turns = parseDialogueTurns(params.scriptChunk);
    const uniqueSpeakers = new Set(turns.map((t) => t.speaker));

    if (turns.length === 0) {
      throw Object.assign(new Error('Dialogue segment contains no speakable text.'), {
        status: 400,
      });
    }

    if (uniqueSpeakers.size === 1) {
      const onlySpeaker = turns[0].speaker;
      const resolvedVoice =
        onlySpeaker === 'Speaker B' ? params.speakerBVoice : params.speakerAVoice;
      const combinedText = turns.map((t) => t.text).join(' ');

      if (isV38Model) {
        contents = [
          {
            role: 'user',
            parts: [
              {
                text: combinedText,
                ...(style ? { speechMetadata: { style } } : {}),
              },
            ],
          },
        ];
      } else {
        const promptText = style
          ? `Speak the following text in this delivery style (${style}):\n\n${combinedText}`
          : combinedText;
        contents = [{ role: 'user', parts: [{ text: promptText }] }];
      }

      speechConfig = {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: resolvedVoice },
        },
      };
    } else {
      if (isV38Model) {
        contents = [
          {
            role: 'user',
            parts: turns.map((turn) => ({
              text: `${turn.speaker}: ${turn.text}`,
              speechMetadata: {
                speaker: turn.speaker,
                ...(style ? { style } : {}),
              },
            })),
          },
        ];
      } else {
        const transcript = turns.map((turn) => `${turn.speaker}: ${turn.text}`).join('\n');
        const promptText = style
          ? `Read the following conversation between Speaker A and Speaker B in this delivery style (${style}):\n\n${transcript}`
          : `Read the following conversation between Speaker A and Speaker B:\n\n${transcript}`;
        contents = [{ role: 'user', parts: [{ text: promptText }] }];
      }

      speechConfig = {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            {
              speaker: 'Speaker A',
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: params.speakerAVoice },
              },
            },
            {
              speaker: 'Speaker B',
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: params.speakerBVoice },
              },
            },
          ],
        },
      };
    }
  } else {
    if (isV38Model) {
      contents = [
        {
          role: 'user',
          parts: [
            {
              text: params.scriptChunk,
              ...(style ? { speechMetadata: { style } } : {}),
            },
          ],
        },
      ];
    } else {
      const promptText = style
        ? `Speak the following narration in this delivery style (${style}):\n\n${params.scriptChunk}`
        : params.scriptChunk;
      contents = [{ role: 'user', parts: [{ text: promptText }] }];
    }

    speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: params.voice },
      },
    };
  }

  const response = await ttsAi.models.generateContent({
    model,
    contents: contents as Parameters<typeof ttsAi.models.generateContent>[0]['contents'],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig,
    } as Parameters<typeof ttsAi.models.generateContent>[0]['config'],
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  const inlineData = audioPart?.inlineData;

  if (!inlineData?.data) {
    throw Object.assign(
      new Error(`Model ${model} returned no audio payload for this segment.`),
      { status: 502 }
    );
  }

  return {
    audioBase64: inlineData.data,
    mimeType: inlineData.mimeType || 'audio/wav',
  };
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST /api/tts.' });
    return;
  }

  if (!verifySameOrigin(req)) {
    res.status(403).json({
      error: 'Cross-origin requests to /api/tts are not permitted.',
    });
    return;
  }

  const body = parseBody(req.body);
  if (!body) {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }

  const rawChunk = typeof body.scriptChunk === 'string' ? body.scriptChunk : body.text;
  const scriptChunk = typeof rawChunk === 'string' ? rawChunk.trim() : '';
  if (!scriptChunk) {
    res.status(400).json({ error: 'scriptChunk is required and cannot be empty.' });
    return;
  }
  if (scriptChunk.length > MAX_SCRIPT_CHUNK_CHARS) {
    res.status(400).json({
      error: `scriptChunk exceeds the ${MAX_SCRIPT_CHUNK_CHARS}-character limit. Split your script into smaller scenes.`,
    });
    return;
  }

  const styleInstruction =
    typeof body.styleInstruction === 'string' ? body.styleInstruction.trim() : '';
  if (styleInstruction.length > MAX_STYLE_INSTRUCTION_CHARS) {
    res.status(400).json({
      error: `styleInstruction exceeds the ${MAX_STYLE_INSTRUCTION_CHARS}-character limit.`,
    });
    return;
  }

  const speakerConfig = body.speakerConfig ?? {};
  const mode = speakerConfig.mode === 'dialogue' ? 'dialogue' : 'single';

  const voice = validateVoice(body.voice, 'Charon');
  const speakerAVoice = validateVoice(speakerConfig.speakerA?.voice, 'Puck');
  const speakerBVoice = validateVoice(speakerConfig.speakerB?.voice, 'Kore');

  if (!voice || !speakerAVoice || !speakerBVoice) {
    res.status(400).json({ error: 'One or more selected voice names are not supported.' });
    return;
  }

  const fallbackOrder = resolveModelFallbackList(body.modelFallbackList);
  if (!fallbackOrder) {
    res.status(400).json({
      error: `modelFallbackList may only contain approved Gemini TTS models (${DEFAULT_TTS_MODEL_FALLBACK_ORDER.join(', ')}).`,
    });
    return;
  }

  let ttsAi: GoogleGenAI;
  try {
    ttsAi = getServerTtsClient();
  } catch (err) {
    const details = extractSafeError(err);
    res.status(details.status).json({ error: details.message });
    return;
  }

  const fallbackTrail: Array<{ model: string; reason: string }> = [];
  let lastError: unknown = null;

  for (let i = 0; i < fallbackOrder.length; i++) {
    const model = fallbackOrder[i];
    try {
      const result = await synthesizeWithModel(ttsAi, model, {
        scriptChunk,
        mode,
        voice,
        speakerAVoice,
        speakerBVoice,
        styleInstruction,
      });

      res.status(200).json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        modelUsed: model,
        fallbackTrail,
      });
      return;
    } catch (err) {
      lastError = err;
      const is429 = isRateLimitError(err);
      const hasNextModel = i < fallbackOrder.length - 1;

      if (is429 && hasNextModel) {
        fallbackTrail.push({
          model,
          reason: '429 rate-limited',
        });
        continue;
      }

      const details = extractSafeError(err);
      res.status(is429 ? 429 : details.status).json({
        error: is429
          ? `All Gemini TTS fallback models hit 429 rate limits (${fallbackOrder.join(' -> ')}). Wait briefly or use a billing-enabled GEMINI_API_KEY.`
          : details.message,
        attemptedModels: [...fallbackTrail.map((f) => f.model), model],
        fallbackTrail,
      });
      return;
    }
  }

  const finalError = extractSafeError(lastError);
  res.status(finalError.status).json({ error: finalError.message });
}
