import { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { MessageAttachment } from '../lib/models';

export function MessageAttachments({ attachments }: { attachments?: MessageAttachment[] }) {
  if (!attachments?.length) return null;
  return (
    <div className="messageAttachments">
      {attachments.map((item, index) => (
        <AttachmentPreview key={item.path || index} item={item} />
      ))}
    </div>
  );
}

function formatSec(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function AttachmentPreview({ item }: { item: MessageAttachment }) {
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => setUnavailable(false), [item.url]);

  if (unavailable) {
    return (
      <div className="attachmentUnavailable" role="status">
        Mídia indisponível ou removida para liberar espaço.
      </div>
    );
  }

  if (item.contentType.startsWith('image/')) {
    return (
      <a className="imageAttachment" href={item.url} target="_blank" rel="noreferrer">
        <img src={item.url} alt={item.name} loading="lazy" onError={() => setUnavailable(true)} />
      </a>
    );
  }

  if (item.contentType.startsWith('audio/')) {
    const duration = formatSec(item.durationSec);
    return (
      <div className="audioAttachment">
        <div className="audioAttachmentHeader">
          <Volume2 size={16} />
          <span>Mensagem de voz</span>
          {duration && <small>{duration}</small>}
        </div>
        <audio controls preload="metadata" onError={() => setUnavailable(true)}>
          <source src={item.url} type={item.contentType} />
        </audio>
      </div>
    );
  }

  return (
    <video
      className="videoAttachment"
      controls
      preload="metadata"
      onError={() => setUnavailable(true)}
    >
      <source src={item.url} type={item.contentType} />
      {item.name}
    </video>
  );
}