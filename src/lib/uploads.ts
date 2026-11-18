import type { User } from 'firebase/auth';
import type { MessageAttachment } from './models';

export const MAX_MESSAGE_FILES = 5;
export const MAX_MESSAGE_BATCH_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const AUDIO_TYPES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a']);

function normalizeMime(type: string): string {
  return type.split(';')[0].trim().toLowerCase();
}

function mediaEndpoint(path: string) {
  const tokenUrl = import.meta.env.VITE_VOICE_TOKEN_URL as string | undefined;
  if (!tokenUrl) throw new Error('Configure VITE_VOICE_TOKEN_URL para habilitar anexos.');
  return `${new URL(tokenUrl).origin}${path}`;
}

export function validateMessageFile(file: File): string | null {
  const mime = normalizeMime(file.type);
  if (IMAGE_TYPES.has(mime)) {
    return file.size <= MAX_IMAGE_BYTES ? null : `${file.name}: imagens podem ter até 10 MB.`;
  }
  if (VIDEO_TYPES.has(mime)) {
    return file.size <= MAX_VIDEO_BYTES ? null : `${file.name}: vídeos podem ter até 50 MB.`;
  }
  if (AUDIO_TYPES.has(mime)) {
    return file.size <= MAX_AUDIO_BYTES ? null : `${file.name}: áudios podem ter até 15 MB.`;
  }
  return `${file.name}: formato não suportado. Use imagem, vídeo ou áudio.`;
}

async function uploadFiles(user: User, files: File[], fields: Record<string, string>): Promise<MessageAttachment[]> {
  const idToken = await user.getIdToken();
  const form = new FormData();
  files.forEach(file => form.append('files', file, file.name));
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));

  const response = await fetch(mediaEndpoint('/media/upload'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: form,
  });

  const data = await response.json() as { attachments?: MessageAttachment[]; error?: string };
  if (!response.ok || !data.attachments) {
    throw new Error(data.error || 'Não foi possível enviar o ficheiro.');
  }
  return data.attachments;
}

export async function uploadMessageFiles(
  files: File[],
  user: User,
  messageId: string,
  target: { type: 'server'; serverId: string; channelId: string } | { type: 'dm'; conversationId: string }
): Promise<MessageAttachment[]> {
  const uploaded: MessageAttachment[] = [];
  try {
    const batchBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (batchBytes > MAX_MESSAGE_BATCH_BYTES) {
      throw new Error('O total de anexos por mensagem pode ter até 50 MB.');
    }
    for (const file of files) {
      const invalid = validateMessageFile(file);
      if (invalid) throw new Error(invalid);
    }
    uploaded.push(
      ...(await uploadFiles(
        user,
        files,
        target.type === 'server'
          ? { scope: 'server', serverId: target.serverId, channelId: target.channelId, messageId }
          : { scope: 'dm', conversationId: target.conversationId, messageId }
      ))
    );
    return uploaded;
  } catch (error) {
    await removeUploadedFiles(uploaded, user);
    throw error;
  }
}

export async function removeUploadedFiles(files: MessageAttachment[], user: User): Promise<void> {
  if (!files.length) return;
  try {
    const idToken = await user.getIdToken();
    await fetch(mediaEndpoint('/media/delete'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: files.map(file => file.path) }),
    });
  } catch {
    /* limpeza best-effort */
  }
}

export function validateAvatarFile(file: File): string | null {
  const mime = normalizeMime(file.type);
  if (!IMAGE_TYPES.has(mime)) return 'Use uma imagem JPG, PNG, WebP, GIF ou AVIF.';
  if (file.size > 5 * 1024 * 1024) return 'A imagem pode ter até 5 MB.';
  return null;
}

export async function uploadProfileImage(file: File, user: User): Promise<MessageAttachment> {
  const invalid = validateAvatarFile(file);
  if (invalid) throw new Error(invalid);
  const [uploaded] = await uploadFiles(user, [file], { scope: 'profile' });
  if (!uploaded) throw new Error('O Worker não retornou a imagem enviada.');
  return uploaded;
}

export async function uploadServerIcon(file: File, serverId: string, user: User): Promise<MessageAttachment> {
  const invalid = validateAvatarFile(file);
  if (invalid) throw new Error(invalid);
  const [uploaded] = await uploadFiles(user, [file], { scope: 'server-icon', serverId });
  if (!uploaded) throw new Error('O Worker não retornou o ícone do servidor.');
  return uploaded;
}

export async function deleteMediaObject(path: string, user: User): Promise<void> {
  await removeUploadedFiles([{ path, url: '', name: '', contentType: '', size: 0 }], user);
}