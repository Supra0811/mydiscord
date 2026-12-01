import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Hash,
  Headphones,
  Menu,
  MessageCircle,
  Plus,
  Settings,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AuthProvider, useAuth } from '../lib/auth';
import { db } from '../lib/firebase';
import type { Channel, Profile, Server } from '../lib/models';
import { useChatStore } from '../store/chat';
import { useCallStore } from '../store/call';
import { Chat } from './Chat';
import { VoiceRoom } from './VoiceRoom';
import { DmChat } from './DmChat';
import { Avatar } from './Avatar';
import { deleteMediaObject, uploadProfileImage, uploadServerIcon } from '../lib/uploads';
import {
  enableNotificationAudio,
  playMessageNotification,
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  testNotificationSounds,
} from '../lib/notificationSounds';
import { isCallStale } from '../lib/callState';
import { setAndroidCallActive, useAndroidPip } from '../lib/androidBridge';
import {
  getEffectiveStatus,
  markUserOffline,
  usePresenceHeartbeat,
  type PresenceSnapshot,
  type PresenceStatus,
} from '../lib/presence';

declare global {
  interface Window {
    electronAPI?: {
      setUnreadCount?: (count: number) => void;
    };
  }
}

type CallInfo = {
  callId: string;
  callerId: string;
  kind: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'declined' | 'ended';
};

type DirectConversation = {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  participantPhotos?: Record<string, string | null>;
  activeCall?: CallInfo;
  createdAt?: { toMillis?: () => number };
  lastMessageAt?: { toMillis?: () => number };
  lastMessageId?: string;
  lastMessageSenderId?: string;
  lastMessagePreview?: string;
};

export function App() {
  return (
    <AuthProvider>
      <Workspace />
    </AuthProvider>
  );
}

function Workspace() {
  const { user, profile, loading, login, signup, google, resetPassword, logout, saveProfile } =
    useAuth();

  const [servers, setServers] = useState<Server[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [serverMembers, setServerMembers] = useState<Profile[]>([]);
  const [directs, setDirects] = useState<DirectConversation[]>([]);
  const [channelsByServer, setChannelsByServer] = useState<Record<string, Channel[]>>({});

  const [activeDm, setActiveDm] = useState<DirectConversation | null>(null);
  const [error, setError] = useState('');
  const [showMembers, setShowMembers] = useState(true);

  const [dmReadAt, setDmReadAt] = useState<Record<string, number>>({});
  const [dmReadMessageId, setDmReadMessageId] = useState<Record<string, string>>({});
  const [channelReadAt, setChannelReadAt] = useState<Record<string, number>>({});
  const [channelReadMessageId, setChannelReadMessageId] = useState<Record<string, string>>({});

  const [liveNotice, setLiveNotice] = useState<DirectConversation | null>(null);
  const [channelNotice, setChannelNotice] = useState<{
    serverId: string;
    channelId: string;
    serverName: string;
    channelName: string;
    preview: string;
    mentioned?: boolean;
  } | null>(null);

  const [browserPermission, setBrowserPermission] = useState(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  const [showCreate, setShowCreate] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [dmPresenceDocs, setDmPresenceDocs] = useState<Record<string, PresenceSnapshot>>({});
  const [presenceTick, setPresenceTick] = useState(0);
  const { preferredStatus, setPreferredStatus } = usePresenceHeartbeat(user?.uid);

  const processedInvite = useRef('');
  const activeDmRef = useRef<DirectConversation | null>(null);
  activeDmRef.current = activeDm;

  const dmIdsKey = directs.map(item => item.id).sort().join('|');
  const serverIdsKey = servers.map(item => item.id).sort().join('|');

  const { server, channel, setServer, setChannel } = useChatStore();
  const { activeCall, openCall, setMinimized, closeCall } = useCallStore();

  const isAndroidPip = useAndroidPip();

  useEffect(() => {
    setAndroidCallActive(Boolean(activeCall));
    return () => setAndroidCallActive(false);
  }, [activeCall]);

  useEffect(() => {
    if (isAndroidPip && activeCall?.minimized) {
      setMinimized(false);
    }
  }, [isAndroidPip, activeCall?.minimized, setMinimized]);

  const activeChannelKeyRef = useRef('');
  activeChannelKeyRef.current = server && channel ? `${server.id}/${channel.id}` : '';

  useEffect(() => {
    const accent = localStorage.getItem('chat-accent') || '#5865f2';
    document.documentElement.style.setProperty('--accent', accent);
  }, []);

  // Revalida estados online/offline periodicamente
  useEffect(() => {
    const timer = window.setInterval(() => setPresenceTick(t => t + 1), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  // Subscreve servidores do utilizador
  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      query(collection(db, 'servers'), where('memberIds', 'array-contains', user.uid)),
      snap => setServers(snap.docs.map(d => ({ id: d.id, ...d.data() } as Server))),
      e => setError(`Não foi possível carregar os servidores: ${message(e)}`)
    );
  }, [user]);

  // Subscreve DMs e notificações em tempo real
  useEffect(() => {
    if (!user) return;
    let initialized = false;
    return onSnapshot(
      query(collection(db, 'dms'), where('participantIds', 'array-contains', user.uid), limit(50)),
      snap => {
        const items = snap.docs.map(d => ({ id: d.id, ...d.data() } as DirectConversation));
        if (initialized) {
          for (const change of snap.docChanges()) {
            if (change.type !== 'modified') continue;
            const dm = { id: change.doc.id, ...change.doc.data() } as DirectConversation;
            if (
              dm.lastMessageSenderId === user.uid ||
              !dm.lastMessageAt ||
              activeDmRef.current?.id === dm.id
            ) {
              continue;
            }
            playMessageNotification();
            setLiveNotice(dm);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              const otherId = dm.participantIds.find(id => id !== user.uid) || '';
              const notification = new Notification(
                dm.participantNames?.[otherId] || 'Nova mensagem',
                { body: dm.lastMessagePreview || 'Enviou uma mensagem' }
              );
              notification.onclick = () => {
                window.focus();
                setActiveDm(dm);
                setServer(null);
                setChannel(null);
                setLiveNotice(null);
              };
            }
          }
        }
        initialized = true;
        setDirects(items);
      },
      e => setError(`Não foi possível carregar as DMs: ${message(e)}`)
    );
  }, [user, setChannel, setServer]);

  // Subscreve canais de todos os servidores (para não lidas e menções @username)
  useEffect(() => {
    if (!user || !serverIdsKey) {
      setChannelsByServer({});
      return;
    }
    setChannelsByServer({});
    const initialized = new Set<string>();
    const unsubs = servers.map(item =>
      onSnapshot(
        collection(db, 'servers', item.id, 'channels'),
        snap => {
          const serverChannels = snap.docs.map(d => ({ id: d.id, ...d.data() } as Channel));
          setChannelsByServer(current => ({ ...current, [item.id]: serverChannels }));

          if (initialized.has(item.id)) {
            for (const change of snap.docChanges()) {
              if (change.type !== 'modified') continue;
              const channelDoc = { id: change.doc.id, ...change.doc.data() } as Channel;
              if (channelDoc.lastMessageSenderId === user.uid || !channelDoc.lastMessageAt) continue;
              if (activeChannelKeyRef.current === `${item.id}/${channelDoc.id}`) continue;

              const isMentioned = Boolean(channelDoc.lastMessageMentions?.includes(user.uid));
              playMessageNotification();

              const notice = {
                serverId: item.id,
                channelId: channelDoc.id,
                serverName: item.name,
                channelName: channelDoc.name,
                preview: channelDoc.lastMessagePreview || 'Nova mensagem',
                mentioned: isMentioned,
              };
              setChannelNotice(notice);

              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                const title = isMentioned
                  ? `@Mencionado em ${item.name} · #${channelDoc.name}`
                  : `${item.name} · #${channelDoc.name}`;
                const notification = new Notification(title, { body: notice.preview });
                notification.onclick = () => {
                  window.focus();
                  setActiveDm(null);
                  setServer(item);
                  setChannel(channelDoc);
                  setChannelNotice(null);
                };
              }
            }
          }
          initialized.add(item.id);
        },
        err => setError(`Não foi possível acompanhar os canais: ${message(err)}`)
      )
    );
    return () => unsubs.forEach(unsubscribe => unsubscribe());
  }, [user?.uid, serverIdsKey]);

  // Estado de leitura de canais
  const channelReadKeys = Object.values(channelsByServer)
    .flat()
    .map(item => `${item.serverId}/${item.id}`)
    .sort()
    .join('|');

  useEffect(() => {
    if (!user || !channelReadKeys) {
      setChannelReadAt({});
      setChannelReadMessageId({});
      return;
    }
    const unsubs = channelReadKeys.split('|').map(key => {
      const [serverId, channelId] = key.split('/');
      return onSnapshot(doc(db, 'servers', serverId, 'channels', channelId, 'readStatus', user.uid), snap => {
        const data = snap.data();
        const value = data?.lastReadAt?.toMillis?.() || 0;
        const messageId = typeof data?.lastReadMessageId === 'string' ? data.lastReadMessageId : '';
        setChannelReadAt(current => (current[key] === value ? current : { ...current, [key]: value }));
        setChannelReadMessageId(current =>
          current[key] === messageId ? current : { ...current, [key]: messageId }
        );
      });
    });
    return () => unsubs.forEach(unsubscribe => unsubscribe());
  }, [user?.uid, channelReadKeys]);

  // Estado de leitura de DMs
  useEffect(() => {
    if (!user || !dmIdsKey) {
      setDmReadAt({});
      setDmReadMessageId({});
      return;
    }
    const unsubs = dmIdsKey.split('|').map(id =>
      onSnapshot(doc(db, 'dms', id, 'readStatus', user.uid), snap => {
        const data = snap.data();
        const value = data?.lastReadAt?.toMillis?.() || 0;
        const messageId = typeof data?.lastReadMessageId === 'string' ? data.lastReadMessageId : '';
        setDmReadAt(current => (current[id] === value ? current : { ...current, [id]: value }));
        setDmReadMessageId(current =>
          current[id] === messageId ? current : { ...current, [id]: messageId }
        );
      })
    );
    return () => unsubs.forEach(unsubscribe => unsubscribe());
  }, [user?.uid, dmIdsKey]);

  // Mantém servidor ativo sincronizado
  useEffect(() => {
    if (!server) return;
    const latest = servers.find(item => item.id === server.id);
    if (latest && latest !== server) setServer(latest);
  }, [servers, server?.id, setServer]);

  // Carrega canais do servidor selecionado
  useEffect(() => {
    if (!server) {
      setChannels([]);
      return;
    }
    return onSnapshot(
      collection(db, 'servers', server.id, 'channels'),
      snap =>
        setChannels(
          snap.docs
            .map(d => ({ id: d.id, ...d.data() } as Channel))
            .sort((a, b) => a.position - b.position)
        ),
      e => setError(`Não foi possível carregar os canais: ${message(e)}`)
    );
  }, [server]);

  // Subscreve perfis e presença dos membros do servidor em tempo real
  const memberIdsKey = server?.memberIds?.slice().sort().join('|') || '';
  useEffect(() => {
    if (!server || !memberIdsKey) {
      setServerMembers([]);
      return;
    }
    const membersMap: Record<string, Profile> = {};
    const unsubs = server.memberIds.map(uid =>
      onSnapshot(doc(db, 'users', uid), snap => {
        if (snap.exists()) {
          membersMap[uid] = snap.data() as Profile;
        } else {
          membersMap[uid] = {
            uid,
            username: uid.slice(0, 8),
            usernameLower: uid.slice(0, 8),
            displayName: 'Usuário',
            photoURL: null,
            status: 'offline',
            createdAt: null as never,
          } as Profile;
        }
        setServerMembers(Object.values(membersMap));
      })
    );
    return () => unsubs.forEach(unsub => unsub());
  }, [server?.id, memberIdsKey]);

  // Subscreve estado online dos contactos das Mensagens Diretas
  const dmOtherIdsKey = useMemo(() => {
    if (!user) return '';
    return Array.from(
      new Set(
        directs
          .map(dm => dm.participantIds.find(id => id !== user.uid) || '')
          .filter(Boolean)
      )
    )
      .sort()
      .join('|');
  }, [directs, user?.uid]);

  useEffect(() => {
    if (!dmOtherIdsKey) {
      setDmPresenceDocs({});
      return;
    }
    const unsubs = dmOtherIdsKey.split('|').map(uid =>
      onSnapshot(doc(db, 'users', uid), snap => {
        const data = snap.exists() ? (snap.data() as PresenceSnapshot) : { status: 'offline' };
        setDmPresenceDocs(prev => ({
          ...prev,
          [uid]: { status: data.status, lastSeenAt: data.lastSeenAt },
        }));
      })
    );
    return () => unsubs.forEach(unsub => unsub());
  }, [dmOtherIdsKey]);

  const dmUserStatus = useMemo(() => {
    const result: Record<string, PresenceStatus> = {};
    for (const [uid, snap] of Object.entries(dmPresenceDocs)) {
      result[uid] = getEffectiveStatus(snap);
    }
    return result;
  }, [dmPresenceDocs, presenceTick]);

  useEffect(() => enableNotificationAudio(), []);

  // Toque de chamada recebida
  useEffect(() => {
    const incoming = directs.find(
      item =>
        item.activeCall?.status === 'ringing' &&
        item.activeCall.callerId !== user?.uid &&
        !isCallStale(item.activeCall)
    );
    if (incoming?.activeCall) {
      startIncomingCallRingtone(`${incoming.id}:${incoming.activeCall.callId}`);
    } else {
      stopIncomingCallRingtone();
    }
  }, [directs, user?.uid]);

  useEffect(() => () => stopIncomingCallRingtone(), []);

  // Processa convite de servidor via URL (?serverInvite=...)
  useEffect(() => {
    if (!user || !profile) return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('serverInvite');
    if (!invite || processedInvite.current === invite) return;
    processedInvite.current = invite;
    const dot = invite.indexOf('.');
    if (dot < 1) {
      setError('Este link de convite é inválido.');
      return;
    }
    const serverId = invite.slice(0, dot);
    const code = invite.slice(dot + 1);
    void (async () => {
      const joinRef = doc(db, 'servers', serverId, 'joinRequests', user.uid);
      try {
        await setDoc(joinRef, { inviteCode: code, createdAt: serverTimestamp() });
        await updateDoc(doc(db, 'servers', serverId), { memberIds: arrayUnion(user.uid) });
        await deleteDoc(joinRef).catch(() => undefined);
        params.delete('serverInvite');
        const suffix = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${suffix ? `?${suffix}` : ''}${window.location.hash}`
        );
        setError('Você entrou no servidor pelo convite.');
      } catch (cause) {
        await deleteDoc(joinRef).catch(() => undefined);
        setError(`Não foi possível aceitar o convite: ${message(cause)}`);
      }
    })();
  }, [user, profile]);

  // Cálculo global de não lidas + integração com Electron (Dock / System Tray badge)
  const totalUnreadCount = useMemo(() => {
    if (!user) return 0;
    let count = 0;

    for (const dm of directs) {
      const readId = dmReadMessageId[dm.id];
      const unread =
        dm.lastMessageSenderId !== user.uid &&
        (dm.lastMessageId && readId
          ? dm.lastMessageId !== readId
          : timestampMillis(dm.lastMessageAt) > (dmReadAt[dm.id] || 0));
      if (unread) count += 1;
      if (
        dm.activeCall?.status === 'ringing' &&
        dm.activeCall.callerId !== user.uid &&
        !isCallStale(dm.activeCall)
      ) {
        count += 1;
      }
    }

    for (const srvChannels of Object.values(channelsByServer)) {
      for (const ch of srvChannels) {
        const key = `${ch.serverId}/${ch.id}`;
        const readId = channelReadMessageId[key];
        const unread =
          ch.type === 'text' &&
          ch.lastMessageSenderId !== user.uid &&
          (ch.lastMessageId && readId
            ? ch.lastMessageId !== readId
            : timestampMillis(ch.lastMessageAt) > (channelReadAt[key] || 0));
        if (unread) count += 1;
      }
    }

    return count;
  }, [
    user,
    directs,
    dmReadMessageId,
    dmReadAt,
    channelsByServer,
    channelReadMessageId,
    channelReadAt,
  ]);

  useEffect(() => {
    window.electronAPI?.setUnreadCount?.(totalUnreadCount);
  }, [totalUnreadCount]);

  if (loading) return <div className="loading">Conectando…</div>;
  if (!user) {
    return (
      <Login
        onLogin={login}
        onSignup={signup}
        onGoogle={google}
        onResetPassword={resetPassword}
        error={error}
        setError={setError}
      />
    );
  }
  if (!profile) return <Onboard save={saveProfile} error={error} setError={setError} />;

  const incomingCall = directs.find(
    d =>
      d.activeCall?.status === 'ringing' &&
      d.activeCall.callerId !== user.uid &&
      !isCallStale(d.activeCall)
  );

  const sortedDirects = [...directs].sort(
    (a, b) => timestampMillis(b.lastMessageAt || b.createdAt) - timestampMillis(a.lastMessageAt || a.createdAt)
  );

  const chooseHome = () => {
    setActiveDm(null);
    setServer(null);
    setChannel(null);
    if (activeCall && !activeCall.minimized) setMinimized(true);
    setMobileMenuOpen(false);
  };

  const enableBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setError('Este navegador não oferece notificações.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission !== 'granted') {
        setError('As notificações foram bloqueadas pelo navegador.');
      }
    } catch {
      setError('Não foi possível ativar as notificações do navegador.');
    }
  };

  const chooseServer = (item: Server) => {
    setActiveDm(null);
    setServer(item);
    if (activeCall && !activeCall.minimized) setMinimized(true);
    setMobileMenuOpen(false);
  };

  const handleLeaveCall = async () => {
    const current = activeCall;
    closeCall();
    if (current?.kind === 'dm' && current.conversationId) {
      await updateDoc(doc(db, 'dms', current.conversationId), {
        'activeCall.status': 'ended',
      }).catch(() => undefined);
    }
  };

  const openDm = async () => {
    const input = prompt('Digite o username da pessoa (ex.: joao_faria)');
    if (!input?.trim()) return;
    try {
      setError('');
      const username = input.trim().replace(/^@/, '').toLowerCase();
      const usernameSnap = await getDoc(doc(db, 'usernames', username));
      if (!usernameSnap.exists()) throw new Error('Não encontrei esse username.');
      const otherUid = usernameSnap.data().uid as string;
      if (otherUid === user.uid) throw new Error('Você não pode iniciar uma conversa consigo mesmo.');
      const otherSnap = await getDoc(doc(db, 'users', otherUid));
      if (!otherSnap.exists()) throw new Error('O perfil dessa pessoa não foi encontrado.');
      const other = otherSnap.data();
      const existing = directs.find(d => d.participantIds.includes(otherUid));
      let conversation = existing;
      if (!conversation) {
        const participantNames: Record<string, string> = {
          [user.uid]: profile.displayName,
          [otherUid]: String(other.displayName || username),
        };
        const participantPhotos: Record<string, string | null> = {
          [user.uid]: profile.photoURL,
          [otherUid]: (other.photoURL as string | null) || null,
        };
        const ref = await addDoc(collection(db, 'dms'), {
          participantIds: [user.uid, otherUid],
          participantNames,
          participantPhotos,
          createdAt: serverTimestamp(),
        });
        conversation = {
          id: ref.id,
          participantIds: [user.uid, otherUid],
          participantNames,
          participantPhotos,
        };
      }
      setServer(null);
      setChannel(null);
      setActiveDm(conversation);
      if (activeCall && !activeCall.minimized) setMinimized(true);
      setMobileMenuOpen(false);
    } catch (e) {
      setError(message(e));
    }
  };

  const createChannel = async (type: 'text' | 'voice') => {
    if (!server) return;
    const name = prompt(type === 'voice' ? 'Nome da sala de voz' : 'Nome do canal de texto');
    if (!name?.trim()) return;
    try {
      const id = crypto.randomUUID();
      await setDoc(doc(db, 'servers', server.id, 'channels', id), {
        name: name.trim(),
        serverId: server.id,
        type,
        category: type === 'voice' ? 'Canais de voz' : 'Canais de texto',
        position: channels.length,
      });
    } catch (e) {
      setError(`Não foi possível criar o canal: ${message(e)}`);
    }
  };

  const createServer = async (name: string) => {
    try {
      setError('');
      const inviteCode = crypto.randomUUID().replace(/-/g, '');
      const ref = await addDoc(collection(db, 'servers'), {
        name: name.trim(),
        ownerId: user.uid,
        memberIds: [user.uid],
        adminIds: [],
        createdAt: serverTimestamp(),
      });
      try {
        await setDoc(doc(db, 'servers', ref.id, 'private', 'invite'), {
          code: inviteCode,
          createdAt: serverTimestamp(),
        });
      } catch (e) {
        setError(`Servidor criado, mas não consegui gerar o convite: ${message(e)}`);
      }
      const newServer = {
        id: ref.id,
        name: name.trim(),
        ownerId: user.uid,
        memberIds: [user.uid],
        adminIds: [],
        createdAt: null as never,
      } as Server;
      setActiveDm(null);
      setServer(newServer);
      setChannel(null);
      setShowCreate(false);
      setMobileMenuOpen(false);
      try {
        await setDoc(doc(db, 'servers', ref.id, 'channels', 'general'), {
          name: 'geral',
          serverId: ref.id,
          type: 'text',
          category: 'Canais de texto',
          position: 0,
        });
      } catch (e) {
        setError(`Servidor criado, mas não consegui criar o canal inicial: ${message(e)}`);
      }
    } catch (e) {
      setError(`Não foi possível criar o servidor: ${message(e)}`);
    }
  };

  const generateInvite = async () => {
    if (!server) return '';
    const inviteRef = doc(db, 'servers', server.id, 'private', 'invite');
    const inviteSnap = await getDoc(inviteRef);
    const existing = inviteSnap.data()?.code;
    let code = typeof existing === 'string' && existing ? existing : '';
    if (!code) {
      code = crypto.randomUUID().replace(/-/g, '');
      await setDoc(inviteRef, { code, createdAt: serverTimestamp() });
    }
    // Remove o campo público legado de servidores criados antes do convite privado.
    if (Object.prototype.hasOwnProperty.call(server, 'inviteCode')) {
      await updateDoc(doc(db, 'servers', server.id), { inviteCode: deleteField() }).catch(
        () => undefined
      );
    }
    return `${window.location.origin}/?serverInvite=${encodeURIComponent(`${server.id}.${code}`)}`;
  };

  const regenerateInvite = async () => {
    if (!server) return '';
    const code = crypto.randomUUID().replace(/-/g, '');
    await setDoc(doc(db, 'servers', server.id, 'private', 'invite'), {
      code,
      createdAt: serverTimestamp(),
    });
    if (Object.prototype.hasOwnProperty.call(server, 'inviteCode')) {
      await updateDoc(doc(db, 'servers', server.id), { inviteCode: deleteField() }).catch(
        () => undefined
      );
    }
    return `${window.location.origin}/?serverInvite=${encodeURIComponent(`${server.id}.${code}`)}`;
  };

  const leaveServer = async () => {
    if (!server || server.ownerId === user.uid) return;
    try {
      if (activeCall?.kind === 'server' && activeCall.serverId === server.id) {
        closeCall();
      }
      await updateDoc(doc(db, 'servers', server.id), {
        memberIds: arrayRemove(user.uid),
      });
      setShowServerSettings(false);
      chooseHome();
    } catch (e) {
      setError(`Não foi possível sair do servidor: ${message(e)}`);
    }
  };

  const deleteServer = async () => {
    if (!server || server.ownerId !== user.uid) return;
    let stage = 'carregar canais';
    try {
      setError('');
      const serverRef = doc(db, 'servers', server.id);
      const channelSnap = await getDocs(collection(db, 'servers', server.id, 'channels'));
      for (const channelDoc of channelSnap.docs) {
        stage = `carregar mensagens de #${String(channelDoc.data().name || channelDoc.id)}`;
        const messagesRef = collection(
          db,
          'servers',
          server.id,
          'channels',
          channelDoc.id,
          'messages'
        );
        while (true) {
          const page = await getDocs(query(messagesRef, limit(450)));
          if (page.empty) break;
          stage = `apagar mensagens de #${String(channelDoc.data().name || channelDoc.id)}`;
          const batch = writeBatch(db);
          page.docs.forEach(item => batch.delete(item.ref));
          await batch.commit();
        }
        stage = `apagar canal #${String(channelDoc.data().name || channelDoc.id)}`;
        await deleteDoc(channelDoc.ref);
      }
      stage = 'carregar pedidos de entrada';
      const requestsRef = collection(db, 'servers', server.id, 'joinRequests');
      while (true) {
        const page = await getDocs(query(requestsRef, limit(450)));
        if (page.empty) break;
        stage = 'apagar pedidos de entrada';
        const batch = writeBatch(db);
        page.docs.forEach(item => batch.delete(item.ref));
        await batch.commit();
      }
      stage = 'apagar convite privado';
      await deleteDoc(doc(db, 'servers', server.id, 'private', 'invite')).catch(
        () => undefined
      );
      stage = 'apagar servidor';
      await deleteDoc(serverRef);
      setShowServerSettings(false);
      chooseHome();
    } catch (e) {
      setError(
        `Falha ao ${stage}: ${message(e)}. Publique as regras atualizadas do Firestore e tente novamente.`
      );
    }
  };

  const changeAdmin = async (memberUid: string, makeAdmin: boolean) => {
    if (!server || server.ownerId !== user.uid) return;
    try {
      await updateDoc(doc(db, 'servers', server.id), {
        adminIds: makeAdmin ? arrayUnion(memberUid) : arrayRemove(memberUid),
      });
    } catch (e) {
      setError(`Não foi possível alterar o cargo: ${message(e)}`);
    }
  };

  const uploadServerLogo = async (file: File) => {
    if (!server) return;
    const uploaded = await uploadServerIcon(file, server.id, user);
    try {
      await updateDoc(doc(db, 'servers', server.id), {
        iconURL: uploaded.url,
        iconPath: uploaded.path,
      });
      if (server.iconPath) {
        await deleteMediaObject(server.iconPath, user).catch(() => undefined);
      }
    } catch (err) {
      await deleteMediaObject(uploaded.path, user).catch(() => undefined);
      throw err;
    }
  };

  const saveSettings = async (displayName: string, accent: string) => {
    await updateDoc(doc(db, 'users', user.uid), { displayName: displayName.trim() });
    localStorage.setItem('chat-accent', accent);
    document.documentElement.style.setProperty('--accent', accent);
  };

  const uploadAvatar = async (file: File) => {
    const uploaded = await uploadProfileImage(file, user);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        photoURL: uploaded.url,
        photoPath: uploaded.path,
      });
      if (profile.photoPath) {
        await deleteMediaObject(profile.photoPath, user).catch(() => undefined);
      }
    } catch (err) {
      await deleteMediaObject(uploaded.path, user).catch(() => undefined);
      throw err;
    }
  };

  const showFullVoiceRoom = Boolean(activeCall && !activeCall.minimized);

  return (
    <main className="shell">
      {mobileMenuOpen && (
        <button
          className="mobileBackdrop"
          aria-label="Fechar navegação"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className="serverRail">
        <button className="homeIcon" title="Mensagens diretas" onClick={chooseHome}>
          <img src="/brand-logo.png" alt="Meu Discord" />
        </button>
        <div className="railDivider" />
        {servers.map(item => (
          <button
            key={item.id}
            title={item.name}
            className={`serverIcon ${server?.id === item.id ? 'selected' : ''}`}
            onClick={() => chooseServer(item)}
          >
            {item.iconURL ? (
              <img src={item.iconURL} alt={item.name} />
            ) : (
              item.name.slice(0, 2).toUpperCase()
            )}
          </button>
        ))}
        <button
          className="addServer"
          title="Criar servidor"
          onClick={() => setShowCreate(true)}
        >
          <Plus />
        </button>
      </aside>

      <aside className={`channelSide ${mobileMenuOpen ? 'mobileVisible' : ''}`}>
        {!server && <header className="serverHeader">Mensagens diretas</header>}

        {server ? (
          <>
            <button
              className="serverHeaderButton"
              onClick={() => setShowServerSettings(true)}
            >
              <span>{server.name}</span>
              <ChevronDown size={16} />
            </button>

            <div className="channelList">
              {channels.map(item => {
                const key = `${server.id}/${item.id}`;
                const lastMessageAt = timestampMillis(item.lastMessageAt);
                const readId = channelReadMessageId[key];
                const unread =
                  item.type === 'text' &&
                  item.lastMessageSenderId !== user.uid &&
                  (item.lastMessageId && readId
                    ? item.lastMessageId !== readId
                    : lastMessageAt > (channelReadAt[key] || 0));

                const isCurrentVoice =
                  item.type === 'voice' &&
                  activeCall?.kind === 'server' &&
                  activeCall.channelId === item.id;

                return (
                  <button
                    key={item.id}
                    className={`channel ${
                      channel?.id === item.id || isCurrentVoice ? 'active' : ''
                    }`}
                    onClick={() => {
                      setActiveDm(null);
                      setMobileMenuOpen(false);
                      if (item.type === 'voice') {
                        if (isCurrentVoice) {
                          setMinimized(false);
                        } else {
                          openCall({
                            roomId: `srv_${server.id}_${item.id}`,
                            title: item.name,
                            subtitle: server.name,
                            kind: 'server',
                            serverId: server.id,
                            channelId: item.id,
                            initialVideo: false,
                          });
                        }
                        return;
                      }
                      setChannel(item);
                      setChannelNotice(null);
                      if (activeCall && !activeCall.minimized) {
                        setMinimized(true);
                      }
                    }}
                  >
                    {item.type === 'voice' ? <Volume2 size={18} /> : <Hash size={18} />}
                    <span>{item.name}</span>
                    {unread && (
                      <i
                        className="unreadDot"
                        title="Mensagens não lidas"
                        aria-label="Mensagens não lidas"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button className="addChannel" onClick={() => void createChannel('text')}>
              <Plus size={15} /> Adicionar canal de texto
            </button>
            <button className="addChannel" onClick={() => void createChannel('voice')}>
              <Volume2 size={15} /> Criar sala de voz
            </button>
          </>
        ) : (
          <div className="channelList">
            <button
              className={`channel ${!activeDm ? 'active' : ''}`}
              onClick={() => {
                setActiveDm(null);
                setMobileMenuOpen(false);
              }}
            >
              <Users size={18} /> Amigos
            </button>
            <button
              className="channel"
              onClick={() => {
                setActiveDm(null);
                setMobileMenuOpen(false);
              }}
            >
              <MessageCircle size={18} /> Mensagens diretas
            </button>

            <div className="muted sectionTitle">MENSAGENS DIRETAS</div>

            {sortedDirects.map(dm => {
              const otherId = dm.participantIds.find(id => id !== user.uid)!;
              const readId = dmReadMessageId[dm.id];
              const unread =
                dm.lastMessageSenderId !== user.uid &&
                (dm.lastMessageId && readId
                  ? dm.lastMessageId !== readId
                  : timestampMillis(dm.lastMessageAt) > (dmReadAt[dm.id] || 0));

              return (
                <button
                  key={dm.id}
                  className={`channel ${activeDm?.id === dm.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveDm(dm);
                    setServer(null);
                    setChannel(null);
                    setLiveNotice(null);
                    if (activeCall && !activeCall.minimized) setMinimized(true);
                    setMobileMenuOpen(false);
                  }}
                >
                  <Avatar
                    name={dm.participantNames?.[otherId] || 'Conversa'}
                    src={dm.participantPhotos?.[otherId]}
                    className="dmAvatar"
                    status={dmUserStatus[otherId] || 'offline'}
                  />
                  <span>{dm.participantNames?.[otherId] || 'Conversa'}</span>
                  {unread && (
                    <i
                      className="unreadDot"
                      title="Mensagens não lidas"
                      aria-label="Mensagens não lidas"
                    />
                  )}
                </button>
              );
            })}

            <button className="channel muted" onClick={() => void openDm()}>
              <Plus size={16} /> Iniciar conversa
            </button>
          </div>
        )}

        {/* Mini-player flutuante quando a chamada está minimizada */}
        {activeCall && activeCall.minimized && (
          <VoiceRoom
            session={activeCall}
            user={user}
            profile={profile}
            onToggleMinimize={() => setMinimized(false)}
            onLeave={() => void handleLeaveCall()}
          />
        )}

        <footer className="selfPanel">
          <div className="selfStatusTrigger">
            <button
              type="button"
              className="selfAvatarButton"
              title="Alterar estado"
              onClick={() => setShowStatusMenu(v => !v)}
            >
              <Avatar
                name={profile.displayName}
                src={profile.photoURL}
                status={preferredStatus}
              />
            </button>
            {showStatusMenu && (
              <div className="statusMenu">
                {(
                  [
                    ['online', 'Online'],
                    ['idle', 'Ausente'],
                    ['dnd', 'Não perturbar'],
                    ['offline', 'Invisível'],
                  ] as [PresenceStatus, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`statusMenuItem ${preferredStatus === value ? 'active' : ''}`}
                    onClick={() => {
                      setPreferredStatus(value);
                      setShowStatusMenu(false);
                    }}
                  >
                    <span className={`statusIndicator status-${value}`} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="selfText">
            <b>{profile.displayName}</b>
            <small>#{profile.username}</small>
          </div>
          <button
            className="iconButton"
            title={
              browserPermission === 'granted'
                ? 'Notificações ativadas'
                : 'Ativar notificações do navegador'
            }
            aria-label="Ativar notificações do navegador"
            onClick={() => void enableBrowserNotifications()}
          >
            <Bell size={18} />
          </button>
          <button
            className="iconButton"
            title="Testar sons de mensagem e ligação"
            aria-label="Testar sons de mensagem e ligação"
            onClick={testNotificationSounds}
          >
            <Headphones size={18} />
          </button>
          <button
            className="iconButton"
            title="Configurações"
            aria-label="Configurações"
            onClick={() => setShowSettings(true)}
          >
            <Settings size={18} />
          </button>
        </footer>
      </aside>

      <section className="mainPanel">
        <button
          className="mobileNavToggle"
          aria-label="Abrir navegação"
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu />
        </button>

        {showFullVoiceRoom && activeCall ? (
          <VoiceRoom
            session={activeCall}
            user={user}
            profile={profile}
            onToggleMinimize={() => setMinimized(true)}
            onLeave={() => void handleLeaveCall()}
          />
        ) : activeDm ? (
          <DmChat conversation={activeDm} user={user} profile={profile} />
        ) : channel ? (
          <Chat
            channel={channel}
            user={user}
            profile={profile}
            members={serverMembers}
            onToggleMembers={() => setShowMembers(v => !v)}
          />
        ) : (
          <div className="emptyState">
            <div className="emptyLogo">
              <img src="/brand-logo.png" alt="Meu Discord" />
            </div>
            <h2>Boas-vindas ao Meu Discord</h2>
            <p>Selecione um canal ou crie um servidor para começar.</p>
            <button className="primary" onClick={() => setShowCreate(true)}>
              Criar servidor
            </button>
          </div>
        )}
      </section>

      {showMembers &&
        channel?.type === 'text' &&
        !showFullVoiceRoom &&
        (() => {
          void presenceTick;
          const list = serverMembers.length ? serverMembers : [profile];
          const withStatus = list.map(member => ({
            member,
            status:
              member.uid === user.uid
                ? preferredStatus
                : getEffectiveStatus(member as Profile & PresenceSnapshot),
          }));
          const onlineList = withStatus.filter(item => item.status !== 'offline');
          const offlineList = withStatus.filter(item => item.status === 'offline');

          return (
            <aside className="members">
              <div className="muted sectionTitle">ONLINE — {onlineList.length}</div>
              {onlineList.map(({ member, status }) => (
                <div className="member" key={member.uid}>
                  <Avatar name={member.displayName} src={member.photoURL} status={status} />
                  <span>{member.displayName}</span>
                </div>
              ))}

              {offlineList.length > 0 && (
                <>
                  <div className="muted sectionTitle">OFFLINE — {offlineList.length}</div>
                  {offlineList.map(({ member }) => (
                    <div className="member offlineMember" key={member.uid}>
                      <Avatar name={member.displayName} src={member.photoURL} status="offline" />
                      <span>{member.displayName}</span>
                    </div>
                  ))}
                </>
              )}
            </aside>
          );
        })()}

      {incomingCall && (
        <button
          className="incomingCallToast"
          onClick={() => {
            setActiveDm(incomingCall);
            setServer(null);
            setChannel(null);
            if (activeCall && !activeCall.minimized) setMinimized(true);
          }}
        >
          {incomingCall.activeCall?.kind === 'video' ? 'Chamada de vídeo' : 'Chamada de voz'} recebida
          de {incomingCall.participantNames?.[incomingCall.activeCall?.callerId || ''] || 'alguém'} ·
          abrir para atender
        </button>
      )}

      {liveNotice && (
        <button
          className="liveMessageNotice"
          onClick={() => {
            setActiveDm(liveNotice);
            setServer(null);
            setChannel(null);
            setLiveNotice(null);
            if (activeCall && !activeCall.minimized) setMinimized(true);
          }}
        >
          Nova mensagem de{' '}
          {(() => {
            const sender = liveNotice.lastMessageSenderId || '';
            return liveNotice.participantNames?.[sender] || 'alguém';
          })()}
          <span>{liveNotice.lastMessagePreview || 'Abrir conversa'}</span>
        </button>
      )}

      {channelNotice && (
        <button
          className={`liveMessageNotice channelMessageNotice ${
            channelNotice.mentioned ? 'mentionToast' : ''
          }`}
          onClick={() => {
            const targetServer = servers.find(item => item.id === channelNotice.serverId);
            const targetChannel = (channelsByServer[channelNotice.serverId] || []).find(
              item => item.id === channelNotice.channelId
            );
            if (targetServer && targetChannel) {
              setActiveDm(null);
              setServer(targetServer);
              setChannel(targetChannel);
              if (activeCall && !activeCall.minimized) setMinimized(true);
              setMobileMenuOpen(false);
            }
            setChannelNotice(null);
          }}
        >
          {channelNotice.mentioned ? '@Mencionado em ' : 'Nova mensagem em '}
          {channelNotice.serverName} · #{channelNotice.channelName}
          <span>{channelNotice.preview}</span>
        </button>
      )}

      {showCreate && (
        <CreateServerDialog onClose={() => setShowCreate(false)} onCreate={createServer} />
      )}

      {showSettings && (
        <SettingsDialog
          displayName={profile.displayName}
          username={profile.username}
          photoURL={profile.photoURL}
          onClose={() => setShowSettings(false)}
          onSave={saveSettings}
          onUploadAvatar={uploadAvatar}
          onLogout={async () => {
            await markUserOffline(user.uid);
            await logout();
          }}
        />
      )}

      {showServerSettings && server && (
        <ServerSettingsDialog
          server={server}
          userId={user.uid}
          onClose={() => setShowServerSettings(false)}
          onUploadIcon={uploadServerLogo}
          onInvite={generateInvite}
          onRegenerateInvite={regenerateInvite}
          onLeave={leaveServer}
          onDeleteServer={deleteServer}
          onChangeAdmin={changeAdmin}
        />
      )}

      {error && (
        <button className="toast" onClick={() => setError('')}>
          {error}
          <X size={14} />
        </button>
      )}
    </main>
  );
}

function message(e: unknown) {
  return e instanceof Error ? e.message : 'Não foi possível concluir. Tente novamente.';
}

function timestampMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function Login({
  onLogin,
  onSignup,
  onGoogle,
  onResetPassword,
  error,
  setError,
}: {
  onLogin: (e: string, p: string) => Promise<void>;
  onSignup: (e: string, p: string) => Promise<void>;
  onGoogle: () => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  error: string;
  setError: (s: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [create, setCreate] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    try {
      setError('');
      await fn();
    } catch (e) {
      setError(message(e));
    }
  };

  const reset = async () => {
    if (!email.trim()) {
      setError('Digite seu email para receber o link de recuperação.');
      return;
    }
    try {
      setError('');
      await onResetPassword(email);
      setError('Email de recuperação enviado. Verifique sua caixa de entrada e spam.');
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <div className="authPage">
      <div className="authCard">
        <div className="brandMark">
          <img src="/brand-logo.png" alt="Meu Discord" />
        </div>
        <h1>Boas-vindas de volta!</h1>
        <p>Estamos muito felizes em te ver novamente.</p>
        <form
          onSubmit={e => {
            e.preventDefault();
            void run(() => (create ? onSignup(email, password) : onLogin(email, password)));
          }}
        >
          <label>
            E-MAIL
            <input required type="email" value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          {!create && (
            <button
              className="textButton forgotPassword"
              type="button"
              onClick={() => void reset()}
            >
              Esqueci minha senha
            </button>
          )}
          <label>
            SENHA
            <input
              required
              minLength={6}
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </label>
          {error && <div className="formError">{error}</div>}
          <button className="primary full">{create ? 'Criar conta' : 'Entrar'}</button>
        </form>
        <button className="secondary full" onClick={() => void run(onGoogle)}>
          Continuar com Google
        </button>
        <small>
          {create ? 'Já tem uma conta?' : 'Precisa de uma conta?'}{' '}
          <a
            onClick={() => {
              setCreate(!create);
              setError('');
            }}
          >
            {create ? 'Entrar' : 'Cadastre-se'}
          </a>
        </small>
      </div>
    </div>
  );
}

function Onboard({
  save,
  error,
  setError,
}: {
  save: (u: string, d: string) => Promise<void>;
  error: string;
  setError: (s: string) => void;
}) {
  const [username, setUsername] = useState('');
  const [display, setDisplay] = useState('');

  return (
    <div className="authPage">
      <form
        className="authCard"
        onSubmit={async e => {
          e.preventDefault();
          try {
            await save(username, display);
          } catch (err) {
            setError(message(err));
          }
        }}
      >
        <div className="brandMark">
          <img src="/brand-logo.png" alt="Meu Discord" />
        </div>
        <h1>Escolha seu nome</h1>
        <p>Seu username será único e fácil de encontrar.</p>
        <label>
          USERNAME
          <input
            required
            minLength={3}
            maxLength={24}
            value={username}
            onChange={e => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
            placeholder="joao_faria"
          />
        </label>
        <label>
          NOME DE EXIBIÇÃO
          <input
            value={display}
            onChange={e => setDisplay(e.target.value)}
            placeholder="Como as pessoas verão você"
          />
        </label>
        {error && <div className="formError">{error}</div>}
        <button className="primary full">Continuar</button>
      </form>
    </div>
  );
}

function CreateServerDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState('');

  return (
    <div className="modalBackdrop" onClick={onClose}>
      <form
        className="modal"
        onClick={e => e.stopPropagation()}
        onSubmit={e => {
          e.preventDefault();
          if (name.trim()) void onCreate(name.trim());
        }}
      >
        <button type="button" className="modalClose" onClick={onClose} aria-label="Fechar">
          <X />
        </button>
        <h2>Crie seu servidor</h2>
        <p>Seu espaço para conversar com amigos.</p>
        <label className="modalLabel">
          NOME DO SERVIDOR
          <input
            autoFocus
            maxLength={80}
            required
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Meu servidor"
          />
        </label>
        <button className="primary full" disabled={!name.trim()}>
          Criar servidor
        </button>
      </form>
    </div>
  );
}

function SettingsDialog({
  displayName,
  username,
  photoURL,
  onClose,
  onSave,
  onUploadAvatar,
  onLogout,
}: {
  displayName: string;
  username: string;
  photoURL: string | null;
  onClose: () => void;
  onSave: (name: string, accent: string) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [name, setName] = useState(displayName);
  const [accent, setAccent] = useState(localStorage.getItem('chat-accent') || '#5865f2');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const accents = ['#5865f2', '#23a559', '#eb459e', '#f0a020'];

  return (
    <div className="modalBackdrop" onClick={onClose}>
      <section className="settingsDialog" onClick={e => e.stopPropagation()}>
        <button className="modalClose" onClick={onClose} aria-label="Fechar">
          <X />
        </button>
        <h2>Configurações do perfil</h2>
        <p>Personalize como sua conta aparece neste dispositivo.</p>
        <div className="profilePhotoEditor">
          <Avatar name={displayName} src={photoURL} className="profilePhotoLarge" />
          <label className="secondary photoUpload">
            {uploading ? 'Enviando foto…' : 'Alterar foto de perfil'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              disabled={uploading}
              onChange={async e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  setError('');
                  setUploading(true);
                  await onUploadAvatar(file);
                } catch (err) {
                  setError(message(err));
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>
        </div>
        <label className="modalLabel">
          NOME DE EXIBIÇÃO
          <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        </label>
        <div className="settingsUsername">
          Username <b>@{username}</b>
        </div>
        <div className="modalLabel">
          COR DE DESTAQUE
          <div className="accentChoices">
            {accents.map(color => (
              <button
                key={color}
                type="button"
                aria-label={`Selecionar cor ${color}`}
                className={`accentChoice ${accent === color ? 'chosen' : ''}`}
                style={{ backgroundColor: color }}
                onClick={() => setAccent(color)}
              />
            ))}
          </div>
        </div>
        {error && <div className="formError">{error}</div>}
        <div className="settingsActions">
          <button className="dangerButton" onClick={() => void onLogout()}>
            Sair da conta
          </button>
          <button
            className="primary"
            disabled={busy || !name.trim()}
            onClick={async () => {
              try {
                setBusy(true);
                setError('');
                await onSave(name, accent);
                onClose();
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </section>
    </div>
  );
}

function ServerSettingsDialog({
  server,
  userId,
  onClose,
  onUploadIcon,
  onInvite,
  onRegenerateInvite,
  onLeave,
  onDeleteServer,
  onChangeAdmin,
}: {
  server: Server;
  userId: string;
  onClose: () => void;
  onUploadIcon: (file: File) => Promise<void>;
  onInvite: () => Promise<string>;
  onRegenerateInvite: () => Promise<string>;
  onLeave: () => Promise<void>;
  onDeleteServer: () => Promise<void>;
  onChangeAdmin: (uid: string, makeAdmin: boolean) => Promise<void>;
}) {
  const [members, setMembers] = useState<
    { uid: string; displayName: string; username: string; photoURL: string | null }[]
  >([]);
  const [inviteUrl, setInviteUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteName, setDeleteName] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isOwner = server.ownerId === userId;
  const isAdmin = Boolean(
    server.memberIds.includes(userId) && server.adminIds?.includes(userId)
  );
  const canManage = isOwner || isAdmin;

  useEffect(() => {
    let active = true;
    void Promise.all(
      server.memberIds.map(async uid => {
        try {
          const snap = await getDoc(doc(db, 'users', uid));
          const data = snap.data();
          return {
            uid,
            displayName: String(data?.displayName || 'Usuário'),
            username: String(data?.username || uid.slice(0, 8)),
            photoURL: (data?.photoURL as string | null) || null,
          };
        } catch {
          return { uid, displayName: 'Usuário', username: uid.slice(0, 8), photoURL: null };
        }
      })
    ).then(items => {
      if (active) setMembers(items);
    });
    return () => {
      active = false;
    };
  }, [server.id, server.memberIds.join('|')]);

  const copyInvite = async () => {
    try {
      const url = await onInvite();
      setInviteUrl(url);
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch (e) {
      setError(message(e));
    }
  };

  const rotateInvite = async () => {
    try {
      const url = await onRegenerateInvite();
      setInviteUrl(url);
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <div className="modalBackdrop" onClick={onClose}>
      <section className="serverSettingsDialog" onClick={e => e.stopPropagation()}>
        <button className="modalClose" onClick={onClose} aria-label="Fechar">
          <X />
        </button>
        <h2>{server.name}</h2>
        <p>Configurações e membros do servidor</p>

        {canManage && (
          <div className="serverSettingsSection">
            <h3>Ícone do servidor</h3>
            <div className="profilePhotoEditor">
              <Avatar name={server.name} src={server.iconURL} className="profilePhotoLarge" />
              <label className="secondary photoUpload">
                {uploadingIcon ? 'Enviando ícone…' : 'Alterar ícone do servidor'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  disabled={uploadingIcon}
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      setError('');
                      setUploadingIcon(true);
                      await onUploadIcon(file);
                    } catch (err) {
                      setError(message(err));
                    } finally {
                      setUploadingIcon(false);
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}

        <div className="serverSettingsSection">
          <h3>Convites</h3>
          {canManage ? (
            <>
              <div className="inviteActions">
                <button className="primary" onClick={() => void copyInvite()}>
                  {copied ? 'Link copiado' : 'Copiar link de convite'}
                </button>
                <button className="secondary" onClick={() => void rotateInvite()}>
                  Gerar novo link
                </button>
              </div>
              {inviteUrl && <input className="inviteLink" readOnly value={inviteUrl} />}
              <small>Gerar um novo link invalida o link anterior.</small>
            </>
          ) : (
            <p className="muted">Somente o dono ou um admin pode convidar pessoas.</p>
          )}
        </div>

        <div className="serverSettingsSection">
          <h3>Membros · {members.length}</h3>
          <div className="serverMembers">
            {members.map(member => {
              const owner = member.uid === server.ownerId;
              const admin = Boolean(server.adminIds?.includes(member.uid));
              return (
                <div className="serverMemberRow" key={member.uid}>
                  <Avatar name={member.displayName} src={member.photoURL} />
                  <div className="serverMemberInfo">
                    <b>{member.displayName}</b>
                    <small>
                      @{member.username}
                      {owner ? ' · Dono' : admin ? ' · Admin' : ''}
                    </small>
                  </div>
                  {isOwner && !owner && (
                    <button
                      className={admin ? 'secondary' : 'primary'}
                      onClick={() =>
                        void onChangeAdmin(member.uid, !admin).catch(e => setError(message(e)))
                      }
                    >
                      {admin ? 'Remover admin' : 'Tornar admin'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {isOwner && (
          <div className="serverSettingsSection dangerSection">
            <h3>Apagar servidor</h3>
            {confirmDelete ? (
              <>
                <p>
                  Esta ação apaga permanentemente o servidor, seus canais e mensagens. Para
                  confirmar, digite <b>{server.name}</b>.
                </p>
                <input
                  className="inviteLink"
                  aria-label="Confirme o nome do servidor"
                  value={deleteName}
                  onChange={e => setDeleteName(e.target.value)}
                  disabled={deleting}
                />
                <div className="inviteActions">
                  <button
                    className="dangerButton"
                    disabled={deleting || deleteName.trim() !== server.name}
                    onClick={async () => {
                      setDeleting(true);
                      setError('');
                      try {
                        await onDeleteServer();
                      } catch (e) {
                        setError(message(e));
                      } finally {
                        setDeleting(false);
                      }
                    }}
                  >
                    {deleting ? 'Apagando servidor…' : 'Confirmar exclusão'}
                  </button>
                  <button
                    className="secondary"
                    disabled={deleting}
                    onClick={() => {
                      setConfirmDelete(false);
                      setDeleteName('');
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Apaga o servidor e todo o histórico de mensagens. Esta ação não pode ser desfeita.
                </p>
                <button className="dangerButton" onClick={() => setConfirmDelete(true)}>
                  Apagar servidor
                </button>
              </>
            )}
          </div>
        )}

        {error && <div className="formError">{error}</div>}

        <div className="settingsActions">
          {isOwner ? (
            <span className="muted">Você é o dono deste servidor.</span>
          ) : (
            <button className="dangerButton" onClick={() => void onLeave()}>
              Sair do servidor
            </button>
          )}
          <button className="secondary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </section>
    </div>
  );
}