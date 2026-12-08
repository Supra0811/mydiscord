import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { db } from '../lib/firebase';
import { modalIn } from '../lib/motion';
import { Badge, type BadgeVariant } from '../components/spellui/badge';
import { TiltCard } from '../components/spellui/tilt-card';
import { Avatar } from './Avatar';

type PublicProfile = {
  username?: string;
  displayName?: string;
  photoURL?: string | null;
  status?: string;
  bio?: string;
  aboutMe?: string;
  createdAt?: { toDate?: () => Date };
};

const statusLabels: Record<string, string> = {
  online: 'Online', idle: 'Ausente', dnd: 'Não perturbe', offline: 'Offline',
};

const statusVariants: Record<string, BadgeVariant> = {
  online: 'success', idle: 'warning', dnd: 'danger', offline: 'default',
};

export function UserProfileDialog({ uid, fallbackName, fallbackUsername, fallbackPhoto, onClose }: {
  uid: string;
  fallbackName: string;
  fallbackUsername?: string;
  fallbackPhoto?: string | null;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => onSnapshot(doc(db, 'users', uid), snapshot => {
    setProfile(snapshot.exists() ? snapshot.data() as PublicProfile : null);
    setLoadError(false);
    setLoading(false);
  }, () => {
    setLoadError(true);
    setLoading(false);
  }), [uid]);

  const displayName = profile?.displayName || fallbackName || 'Usuário';
  const username = profile?.username || fallbackUsername || '';
  const status = profile?.status || 'offline';
  const bio = profile?.bio || profile?.aboutMe || '';
  let memberSince = '';
  try {
    const date = profile?.createdAt?.toDate?.();
    if (date && !Number.isNaN(date.getTime())) {
      memberSince = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
    }
  } catch { /* An incomplete/legacy profile may not have a valid creation date. */ }

  return <div className="modalBackdrop profileBackdrop" onClick={onClose}>
    <motion.section
      className="userProfileDialog"
      role="dialog"
      aria-modal="true"
      aria-label={`Perfil de ${displayName}`}
      initial="hidden"
      animate="visible"
      variants={modalIn(Boolean(reducedMotion))}
      onClick={event => event.stopPropagation()}
    >
      <button className="modalClose" onClick={onClose} aria-label="Fechar perfil"><X/></button>
      <TiltCard className="profileTilt">
        <div className="profileCover"/>
        <Avatar name={displayName} src={profile?.photoURL || fallbackPhoto} className="profileDialogAvatar"/>
        <div className="profileDialogIdentity">
          <h2>{displayName}</h2>
          <div className="profileDialogMeta">
            {username && <span className="profileDialogUsername">@{username}</span>}
            {!loading && (
              <Badge variant={statusVariants[status] || 'default'} size="sm">
                {statusLabels[status] || 'Offline'}
              </Badge>
            )}
          </div>
        </div>
        <div className="profileDialogDetails">
          {loading ? <p className="muted">Carregando perfil…</p> : <>
            <div className="profileInfoRow"><span className={`statusIndicator status-${status}`}/><span>{statusLabels[status] || 'Offline'}</span></div>
            <div className="profileInfoBlock"><b>SOBRE MIM</b><p>{bio || 'Este usuário ainda não adicionou uma descrição.'}</p></div>
            {memberSince && <div className="profileInfoBlock"><b>MEMBRO DESDE</b><p>{memberSince}</p></div>}
            {loadError && <small className="muted">Algumas informações não puderam ser atualizadas.</small>}
          </>}
        </div>
      </TiltCard>
    </motion.section>
  </div>;
}
