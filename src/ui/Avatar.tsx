import type { PresenceStatus } from '../lib/presence';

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
  const initial = (name || '?').trim().charAt(0).toUpperCase();

  const circle = (
    <div className={`avatar ${className}`}>
      {src ? <img src={src} alt={name} /> : initial}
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