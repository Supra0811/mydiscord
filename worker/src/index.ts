import { createRemoteJWKSet, jwtVerify } from 'jose';

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  FIREBASE_PROJECT_ID: string;
  SUPABASE_URL: string;
  SUPABASE_BUCKET: string;
  SUPABASE_STORAGE_KEY: string;
  UPLOAD_RATE_LIMITER?: RateLimitBinding;
}

const firebaseKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

// Origens reais da aplicação (web, Android/iOS via Capacitor e desktop).
const ALLOWED_ORIGINS = new Set([
  'https://mensagens-8683c.web.app',
  'https://mensagens-8683c.firebaseapp.com',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'file://',
  'null',
]);

const BASE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    return { ...BASE_CORS_HEADERS, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return BASE_CORS_HEADERS;
}

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  return !origin || ALLOWED_ORIGINS.has(origin);
}

const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 50 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const FREE_STORAGE_LIMIT_BYTES = 1_000_000_000;
const STORAGE_HEADROOM_BYTES = 25 * 1024 * 1024;
const STORAGE_PAGE_SIZE = 1000;
const MAX_SCANNED_OBJECTS = 25_000;

function safeSegment(value: string) { return /^[a-zA-Z0-9_-]{1,128}$/.test(value); }
function cleanName(value: string) { return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'file'; }

async function verifyMembership(env: Env, token: string, path: string): Promise<boolean> {
  const response = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.ok;
}

function objectHeaders(env: Env): Record<string, string> {
  const key = env.SUPABASE_STORAGE_KEY;
  // Current sb_secret keys are API keys, not JWTs. Legacy service_role keys still need Authorization.
  return key.startsWith('sb_secret_') ? { apikey: key } : { Authorization: `Bearer ${key}`, apikey: key };
}

interface StorageObject {
  path: string;
  size: number;
  createdAt: number;
}
interface StorageListEntry {
  id: string | null;
  name: string;
  metadata?: { size?: string | number } | null;
  size?: string | number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

async function listBucketObjects(env: Env): Promise<StorageObject[]> {
  if (!env.SUPABASE_STORAGE_KEY) throw new Error('SUPABASE_STORAGE_KEY is not configured.');
  if (!env.SUPABASE_URL || !env.SUPABASE_BUCKET) throw new Error('Supabase Storage configuration is incomplete.');
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const bucket = encodeURIComponent(env.SUPABASE_BUCKET);
  const objects: StorageObject[] = [];
  let cursor: string | undefined;
  do {
      const response = await fetch(`${base}/storage/v1/object/list-v2/${bucket}`, {
        method: 'POST',
        headers: { ...objectHeaders(env), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: '', limit: STORAGE_PAGE_SIZE, with_delimiter: false, ...(cursor ? { cursor } : {}) }),
      });
      if (!response.ok) {
        // Keep the response body out of the browser, but include the HTTP status in Worker logs
        // so Cloudflare Logs can identify invalid credentials, bucket names, and API errors.
        const responseDetail = (await response.text()).slice(0, 300);
        throw new Error(`Storage listing failed (${response.status}): ${responseDetail}`);
      }
      const page = await response.json() as { objects?: StorageListEntry[]; hasNext?: boolean; nextCursor?: string | null };
      const entries = page.objects;
      if (!Array.isArray(entries)) throw new Error('Storage returned an invalid listing.');
      for (const entry of entries) {
        if (!entry?.name || entry.id == null) continue;
        const path = entry.name;
        const size = Number(entry.metadata?.size ?? entry.size);
        if (!Number.isFinite(size) || size < 0) throw new Error('Storage returned an object without a valid size.');
        objects.push({ path, size, createdAt: Date.parse(entry.created_at || entry.updated_at || '') || 0 });
        if (objects.length > MAX_SCANNED_OBJECTS) throw new Error('Storage scan exceeded its safe object limit.');
      }
      if (!page.hasNext) break;
      if (!page.nextCursor || page.nextCursor === cursor) throw new Error('Storage returned an invalid pagination cursor.');
      cursor = page.nextCursor;
  } while (cursor);
  return objects;
}

async function deleteStorageObjects(env: Env, paths: string[]): Promise<void> {
  if (!paths.length) return;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const endpoint = `${base}/storage/v1/object/${encodeURIComponent(env.SUPABASE_BUCKET)}`;
  for (let index = 0; index < paths.length; index += 100) {
    const response = await fetch(endpoint, {
      method: 'DELETE', headers: { ...objectHeaders(env), 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: paths.slice(index, index + 100) }),
    });
    if (!response.ok) throw new Error(`Storage deletion failed (${response.status}).`);
  }
}

async function makeStorageRoom(env: Env, incomingBytes: number): Promise<void> {
  const objects = await listBucketObjects(env);
  const total = objects.reduce((sum, object) => sum + object.size, 0);
  const targetBytes = FREE_STORAGE_LIMIT_BYTES - STORAGE_HEADROOM_BYTES;
  if (total + incomingBytes <= targetBytes) return;

  // Only app message media can be evicted; the profile/ tree is deliberately never a candidate.
  const candidates = objects
    .filter(object => object.path.startsWith('server/') || object.path.startsWith('dm/'))
    .sort((a, b) => a.createdAt - b.createdAt || a.path.localeCompare(b.path));
  const pathsToDelete: string[] = [];
  let projected = total + incomingBytes;
  for (const candidate of candidates) {
    if (projected <= targetBytes) break;
    pathsToDelete.push(candidate.path);
    projected -= candidate.size;
  }
  if (projected > targetBytes) {
    throw new Error('The storage quota is occupied by profile or non-message files; no message media can be safely removed.');
  }
  await deleteStorageObjects(env, pathsToDelete);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const reply = (data: unknown, status = 200) =>
      Response.json(data, { status, headers: corsHeaders(request) });

    if (!isAllowedOrigin(request)) {
      return reply({ error: 'Origem não autorizada.' }, 403);
    }
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(request) });
    if (!['GET', 'POST'].includes(request.method)) return reply({ error: 'Method not allowed' }, 405);

    const auth = request.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return reply({ error: 'Faça login novamente para continuar.' }, 401);
    const idToken = auth.slice(7);
    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, firebaseKeys, {
        issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
        audience: env.FIREBASE_PROJECT_ID,
      }));
    } catch { return reply({ error: 'Sessão inválida. Entre novamente.' }, 401); }
    const uid = payload.sub;
    if (!uid) return reply({ error: 'Sessão inválida.' }, 401);

    try {
      if (url.pathname === '/media/upload') {
        if (env.UPLOAD_RATE_LIMITER) {
          const { success } = await env.UPLOAD_RATE_LIMITER.limit({ key: `media-upload:${uid}` });
          if (!success) {
            return reply({ error: 'Muitos envios em pouco tempo. Aguarde um minuto e tente novamente.' }, 429);
          }
        }

        const form = await request.formData();
        const files = form.getAll('files').filter((value): value is File => value instanceof File);
        const scope = String(form.get('scope') || '');
        if (!files.length || files.length > 5) return reply({ error: 'Envie de 1 a 5 arquivos.' }, 400);
        if (scope === 'profile' && files.length !== 1) return reply({ error: 'Envie uma foto de perfil por vez.' }, 400);
        for (const file of files) {
          const isImage = IMAGE_TYPES.has(file.type);
          const isVideo = VIDEO_TYPES.has(file.type);
          if (!isImage && !isVideo) return reply({ error: `${file.name}: formato não permitido.` }, 415);
          if (scope === 'profile' && (!isImage || file.size > 5 * 1024 * 1024)) return reply({ error: 'Foto de perfil deve ser imagem de até 5 MB.' }, 413);
          if (scope !== 'profile' && file.size > (isImage ? IMAGE_LIMIT : VIDEO_LIMIT)) return reply({ error: `${file.name}: arquivo acima do limite permitido.` }, 413);
        }

        let folder: string;
        if (scope === 'profile') {
          folder = `profile/${uid}`;
        } else if (scope === 'server') {
          const serverId = String(form.get('serverId') || ''), channelId = String(form.get('channelId') || '');
          const messageId = String(form.get('messageId') || '');
          if (![serverId, channelId, messageId].every(safeSegment)) return reply({ error: 'Destino inválido.' }, 400);
          if (!await verifyMembership(env, idToken, `servers/${serverId}/channels/${channelId}`)) return reply({ error: 'Você não tem acesso a este canal.' }, 403);
          folder = `server/${serverId}/${channelId}/${uid}/${messageId}`;
        } else if (scope === 'dm') {
          const conversationId = String(form.get('conversationId') || ''), messageId = String(form.get('messageId') || '');
          if (![conversationId, messageId].every(safeSegment)) return reply({ error: 'Conversa inválida.' }, 400);
          if (!await verifyMembership(env, idToken, `dms/${conversationId}`)) return reply({ error: 'Você não participa desta conversa.' }, 403);
          folder = `dm/${conversationId}/${uid}/${messageId}`;
        } else return reply({ error: 'Destino inválido.' }, 400);

        const incomingBytes = files.reduce((sum, file) => sum + file.size, 0);
        try { await makeStorageRoom(env, incomingBytes); }
        catch (error) {
          const detail = error instanceof Error ? error.message : '';
          console.error('Supabase Storage quota preflight failed:', detail);
          if (detail.includes('occupied by profile')) return reply({ error: 'O espaço livre está ocupado por fotos de perfil. Apague uma foto de perfil antiga ou libere espaço no Supabase.' }, 507);
          return reply({ error: 'Não foi possível verificar o espaço do Supabase; nenhum arquivo novo foi enviado.' }, 503);
        }

        const base = env.SUPABASE_URL.replace(/\/$/, '');
        const bucket = encodeURIComponent(env.SUPABASE_BUCKET);
        const attachments: { path: string; url: string; name: string; contentType: string; size: number }[] = [];
        try {
          for (const file of files) {
            const path = `${folder}/${crypto.randomUUID()}-${cleanName(file.name)}`;
            const encodedPath = path.split('/').map(encodeURIComponent).join('/');
            const stored = await fetch(`${base}/storage/v1/object/${bucket}/${encodedPath}`, {
              method: 'POST', headers: { ...objectHeaders(env), 'Content-Type': file.type, 'x-upsert': 'false' }, body: file.stream(),
            });
            if (!stored.ok) throw new Error('O armazenamento recusou um dos arquivos.');
            attachments.push({ path, url: `${base}/storage/v1/object/public/${bucket}/${encodedPath}`, name: file.name, contentType: file.type, size: file.size });
          }
        } catch {
          await deleteStorageObjects(env, attachments.map(item => item.path)).catch(() => undefined);
          return reply({ error: 'O armazenamento recusou o arquivo. Confira o espaço gratuito disponível.' }, 502);
        }
        return reply({ attachments });
      }

      if (url.pathname === '/media/delete') {
        const body = await request.json() as { paths?: unknown };
        if (!Array.isArray(body.paths) || body.paths.length > 5) return reply({ error: 'Lista inválida.' }, 400);
        const paths = body.paths.filter((value): value is string => typeof value === 'string' && (
          value.startsWith(`profile/${uid}/`) || (value.startsWith('server/') && value.split('/')[3] === uid) || (value.startsWith('dm/') && value.split('/')[2] === uid)
        ));
        if (!paths.length) return reply({ ok: true });
        try { await deleteStorageObjects(env, paths); }
        catch { return reply({ error: 'Não foi possível remover o arquivo.' }, 502); }
        return reply({ ok: true });
      }
      return reply({ error: 'Rota não encontrada.' }, 404);
    } catch {
      return reply({ error: 'Não foi possível concluir a solicitação.' }, 500);
    }
  },
};
