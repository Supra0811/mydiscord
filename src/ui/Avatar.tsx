import type { PresenceStatus } from '../lib/presence';
import { FallbackAvatar } from '../components/spellui/fallback-avatar';

const STATUS_LABELS: Record<PresenceStatus, string> = {
  online: 'Online',
  idle: 'Ausente',
  dnd: 'Não perturbar',
  offline: 'Offline',
};

export function Avatar({
  name,
  src,
  className = '',
  status,
}: {
  name: string;
  src?: string | null;
  className?: string;
  status?: PresenceStatus;
}) {
  const circle = (
    <div
      className={`avatar ${className}`}
      role={src ? undefined : 'img'}
      aria-label={src ? undefined : name || 'Usuário'}
    >
      {src ? <img src={src} alt={name} /> : <FallbackAvatar name={name || '?'} size="fill" />}
    </div>
  );

  if (!status) return circle;

  return (
    <div className="avatarWrap" title={STATUS_LABELS[status]}>
      {circle}
      <span className={`statusDot status-${status}`} aria-label={STATUS_LABELS[status]} />
    </div>
  );
}
