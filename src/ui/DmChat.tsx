import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { MessageCircle, Paperclip, Phone, Pin, Search, Send, Video, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import type { ChatMessage, MessageAttachment, Profile } from '../lib/models';
import { db } from '../lib/firebase';
import { fadeUp } from '../lib/motion';
import { Badge } from '../components/spellui/badge';
import { BlurReveal } from '../components/spellui/blur-reveal';
import { Kbd } from '../components/spellui/kbd';
import { Spinner } from '../components/spellui/spinner';
import {
  MAX_MESSAGE_FILES,
  removeUploadedFiles,
  uploadMessageFiles,
  validateMessageFile,
} from '../lib/uploads';
import { Avatar } from './Avatar';
import { MessageAttachments } from './MessageAttachments';
import { playMessageNotification } from '../lib/notificationSounds';
import { GifPicker, type GiphyGif } from './GifPicker';
import { EmojiPicker } from './EmojiPicker';
import { VoiceRecorder } from './VoiceRecorder';
import { UserProfileDialog } from './UserProfileDialog';
import { CALL_HEARTBEAT_INTERVAL_MS, isCallStale, type CallState } from '../lib/callState';
import { useCallStore } from '../store/call';

type CallInfo = CallState;
type Conversation = {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  activeCall?: CallInfo;
};

function tsMillis(value: unknown): number {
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

function renderTextWithMentions(text: string, myUsername: string): ReactNode {
  const parts = text.split(/(@[a-z0-9_]{3,24})/gi);
  return parts.map((part, idx) => {
    if (/^@[a-z0-9_]{3,24}$/i.test(part)) {
      const isMe = part.slice(1).toLowerCase() === myUsername.toLowerCase();
      return (
        <span key={idx} className={isMe ? 'mentionBadge selfMention' : 'mentionBadge'}>
          {part}
        </span>
      );
    }
    return part;
  });
}

export function DmChat({
  conversation,
  user,
  profile,
}: {
  conversation: Conversation;
  user: User;
  profile: Profile;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [call, setCall] = useState<CallInfo | null>(conversation.activeCall || null);
  const [otherUsername, setOtherUsername] = useState('');
  const [otherPhotoURL, setOtherPhotoURL] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<{
    uid: string;
    name: string;
    username: string;
    photo: string | null;
  } | null>(null);

  const [otherTyping, setOtherTyping] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPinned, setShowPinned] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const end = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastTypingSentRef = useRef(0);
  const messageRefs = useRef<Record<string, HTMLElement | null>>({});

  const { activeCall, openCall, closeCall } = useCallStore();
  const inThisDmCall =
    activeCall?.kind === 'dm' && activeCall.conversationId === conversation.id;

  const otherId = conversation.participantIds.find(id => id !== user.uid)!;
  const otherName = conversation.participantNames?.[otherId] || 'Mensagem direta';

  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setShowPinned(false);
    setMentionQuery(null);
    lastTypingSentRef.current = 0;
  }, [conversation.id]);

  // Atalhos de busca: "/" abre, "Esc" fecha.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (event.key === '/' && !searchOpen && !typing) {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === 'Escape' && searchOpen) {
        setSearchQuery('');
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  // Subscreve as 200 mensagens mais recentes
  useEffect(() => {
    let initialized = false;
    const q = query(
      collection(db, 'dms', conversation.id, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    return onSnapshot(
      q,
      snap => {
        if (
          initialized &&
          snap.docChanges().some(change => change.type === 'added' && change.doc.data().authorId !== user.uid)
        ) {
          playMessageNotification();
        }
        initialized = true;
        const ordered = snap.docs
          .map(d => ({ id: d.id, ...d.data() } as ChatMessage))
          .reverse();
        setMessages(ordered);

        const lastMessageId = ordered.length ? ordered[ordered.length - 1].id : '';
        void setDoc(
          doc(db, 'dms', conversation.id, 'readStatus', user.uid),
          { lastReadAt: serverTimestamp(), lastReadMessageId: lastMessageId },
          { merge: true }
        ).catch(() => undefined);
      },
      () => setError('Não foi possível carregar as mensagens desta conversa.')
    );
  }, [conversation.id, user.uid]);

  // Subscreve estado da chamada na DM
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'dms', conversation.id),
        snap => {
          setCall(snap.exists() ? (snap.data().activeCall as CallInfo | null) || null : null);
        },
        () => setError('Não foi possível verificar chamadas nesta conversa.')
      ),
    [conversation.id]
  );

  // Subscreve perfil atualizado do outro participante
  useEffect(
    () =>
      onSnapshot(doc(db, 'users', otherId), snap => {
        if (snap.exists()) {
          setOtherUsername(String(snap.data().username || ''));
          setOtherPhotoURL((snap.data().photoURL as string | null) || null);
        }
      }),
    [otherId]
  );

  // Subscreve indicador "digitando…" na subcoleção typing
  useEffect(() => {
    const typingCol = collection(db, 'dms', conversation.id, 'typing');
    let otherUpdatedAt = 0;

    const refresh = () => {
      setOtherTyping(otherUpdatedAt > 0 && Date.now() - otherUpdatedAt < 6000);
    };

    const unsub = onSnapshot(typingCol, snap => {
      const otherDoc = snap.docs.find(d => d.id === otherId);
      otherUpdatedAt = otherDoc ? tsMillis(otherDoc.data().updatedAt) || Date.now() : 0;
      refresh();
    });

    const interval = window.setInterval(refresh, 2000);
    return () => {
      unsub();
      window.clearInterval(interval);
      void deleteDoc(doc(db, 'dms', conversation.id, 'typing', user.uid)).catch(() => undefined);
    };
  }, [conversation.id, otherId, user.uid]);

  // Heartbeat da chamada ativa na DM
  useEffect(() => {
    if (!inThisDmCall || !call || !['ringing', 'accepted'].includes(call.status)) return;
    const callId = call.callId;
    const heartbeat = async () => {
      try {
        await runTransaction(db, async transaction => {
          const ref = doc(db, 'dms', conversation.id);
          const snapshot = await transaction.get(ref);
          const current = snapshot.data()?.activeCall as CallInfo | undefined;
          if (
            !current ||
            current.callId !== callId ||
            !['ringing', 'accepted'].includes(current.status)
          ) {
            return;
          }
          transaction.update(ref, { 'activeCall.heartbeatAt': serverTimestamp() });
        });
      } catch {
        /* erro transitório de rede */
      }
    };
    const timer = window.setInterval(() => void heartbeat(), CALL_HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [inThisDmCall, call?.callId, call?.status, conversation.id]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      end.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, searchQuery]);

  useEffect(() => {
    if (inThisDmCall && (call?.status === 'ended' || call?.status === 'declined')) {
      closeCall();
    }
  }, [inThisDmCall, call?.status, closeCall]);

  const startCall = async (kind: 'audio' | 'video') => {
    try {
      setError('');
      const callId = crypto.randomUUID().replace(/-/g, '');
      const next: CallInfo = { callId, callerId: user.uid, kind, status: 'ringing' };
      const conversationRef = doc(db, 'dms', conversation.id);

      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(conversationRef);
        if (!snapshot.exists()) throw new Error('Esta conversa não existe mais.');
        const current = snapshot.data().activeCall as CallInfo | undefined;
        if (current && ['ringing', 'accepted'].includes(current.status) && !isCallStale(current)) {
          throw new Error(
            'Já existe uma chamada ativa nesta conversa. Encerre-a ou aguarde expirar.'
          );
        }
        transaction.update(conversationRef, {
          activeCall: {
            ...next,
            createdAt: serverTimestamp(),
            heartbeatAt: serverTimestamp(),
          },
        });
      });

      const now = Date.now();
      setCall({ ...next, createdAt: now, heartbeatAt: now });
      openCall({
        roomId: `dm_${conversation.id}_${callId}`,
        title: otherName,
        subtitle: kind === 'video' ? 'Chamada de vídeo' : 'Chamada de voz',
        kind: 'dm',
        conversationId: conversation.id,
        callId,
        initialVideo: kind === 'video',
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível iniciar a chamada.');
    }
  };

  const answerCall = async () => {
    if (!call || isCallStale(call)) return;
    try {
      await updateDoc(doc(db, 'dms', conversation.id), {
        'activeCall.status': 'accepted',
        'activeCall.heartbeatAt': serverTimestamp(),
      });
      setCall({ ...call, status: 'accepted', heartbeatAt: Date.now() });
      openCall({
        roomId: `dm_${conversation.id}_${call.callId}`,
        title: otherName,
        subtitle: call.kind === 'video' ? 'Chamada de vídeo' : 'Chamada de voz',
        kind: 'dm',
        conversationId: conversation.id,
        callId: call.callId,
        initialVideo: call.kind === 'video',
      });
    } catch {
      setError('Não foi possível atender. Confira as regras do Firestore.');
    }
  };

  const cancelOutgoingCall = async () => {
    if (!call) return;
    closeCall();
    try {
      await updateDoc(doc(db, 'dms', conversation.id), { 'activeCall.status': 'ended' });
    } catch {
      setError('Não foi possível cancelar a chamada remotamente.');
    }
  };

  const clearTypingStatus = () => {
    lastTypingSentRef.current = 0;
    void deleteDoc(doc(db, 'dms', conversation.id, 'typing', user.uid)).catch(() => undefined);
  };

  const handleTextChange = (value: string) => {
    setText(value);
    const match = value.match(/(?:^|\s)@([a-z0-9_]*)$/i);
    setMentionQuery(match ? match[1].toLowerCase() : null);

    if (!value.trim()) {
      clearTypingStatus();
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      void setDoc(doc(db, 'dms', conversation.id, 'typing', user.uid), {
        uid: user.uid,
        name: profile.displayName || profile.username,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  };

  const insertMention = (username: string) => {
    const replaced = text.replace(/(^|\s)@[a-z0-9_]*$/i, `$1@${username} `);
    setText(replaced);
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const insertEmoji = (emoji: string) => {
    setText(prev => `${prev}${emoji}`);
    inputRef.current?.focus();
  };

  const detectMentions = (body: string): string[] => {
    const matches = Array.from(body.matchAll(/@([a-z0-9_]{3,24})/gi)).map(m =>
      m[1].toLowerCase()
    );
    const uids = new Set<string>();
    for (const uname of matches) {
      if (otherUsername && uname === otherUsername.toLowerCase()) uids.add(otherId);
      if (uname === profile.username.toLowerCase()) uids.add(user.uid);
    }
    return Array.from(uids);
  };

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(event.target.files || []);
    event.target.value = '';
    const next = [...files];
    for (const file of incoming) {
      const issue = validateMessageFile(file);
      if (issue) {
        setError(issue);
        continue;
      }
      if (next.length >= MAX_MESSAGE_FILES) {
        setError(`Você pode anexar até ${MAX_MESSAGE_FILES} ficheiros por mensagem.`);
        break;
      }
      next.push(file);
    }
    setFiles(next);
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if ((!body && !files.length) || sending) return;
    setSending(true);
    setError('');
    setMentionQuery(null);
    clearTypingStatus();

    let uploaded: MessageAttachment[] = [];
    const messageRef = doc(collection(db, 'dms', conversation.id, 'messages'));

    try {
      if (files.length) {
        uploaded = await uploadMessageFiles(files, user, messageRef.id, {
          type: 'dm',
          conversationId: conversation.id,
        });
      }
      const mentions = detectMentions(body);

      await setDoc(messageRef, {
        authorId: user.uid,
        authorName: profile.displayName || profile.username,
        authorUsername: profile.username,
        authorPhoto: profile.photoURL,
        text: body,
        attachments: uploaded,
        mentions,
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'dms', conversation.id), {
        lastMessageAt: serverTimestamp(),
        lastMessageId: messageRef.id,
        lastMessageSenderId: user.uid,
        lastMessagePreview: body || (files.length ? 'Foto ou vídeo' : 'Anexo'),
      });

      setText('');
      setFiles([]);
    } catch (cause) {
      if (uploaded.length) await removeUploadedFiles(uploaded, user);
      setError(cause instanceof Error ? cause.message : 'Falha ao enviar a mensagem.');
    } finally {
      setSending(false);
    }
  };

  const sendVoiceNote = async (file: File, durationSec: number) => {
    const messageRef = doc(collection(db, 'dms', conversation.id, 'messages'));
    const uploaded = await uploadMessageFiles([file], user, messageRef.id, {
      type: 'dm',
      conversationId: conversation.id,
    });
    const audioAttachment: MessageAttachment = { ...uploaded[0], durationSec };

    await setDoc(messageRef, {
      authorId: user.uid,
      authorName: profile.displayName || profile.username,
      authorUsername: profile.username,
      authorPhoto: profile.photoURL,
      text: '',
      attachments: [audioAttachment],
      mentions: [],
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'dms', conversation.id), {
      lastMessageAt: serverTimestamp(),
      lastMessageId: messageRef.id,
      lastMessageSenderId: user.uid,
      lastMessagePreview: 'Mensagem de voz',
    });
  };

  const sendGif = async (gif: GiphyGif) => {
    const messageRef = doc(collection(db, 'dms', conversation.id, 'messages'));
    await setDoc(messageRef, {
      authorId: user.uid,
      authorName: profile.displayName || profile.username,
      authorUsername: profile.username,
      authorPhoto: profile.photoURL,
      text: '',
      attachments: [
        {
          path: `giphy-${gif.id}`,
          url: gif.url,
          name: gif.title,
          contentType: 'image/gif',
          size: 0,
        },
      ],
      mentions: [],
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'dms', conversation.id), {
      lastMessageAt: serverTimestamp(),
      lastMessageId: messageRef.id,
      lastMessageSenderId: user.uid,
      lastMessagePreview: 'GIF',
    });
  };

  const toggleReaction = async (msg: ChatMessage, emoji: string) => {
    const currentUsers = msg.reactions?.[emoji] || [];
    const hasReacted = currentUsers.includes(user.uid);
    const msgRef = doc(db, 'dms', conversation.id, 'messages', msg.id);
    try {
      await updateDoc(msgRef, {
        [`reactions.${emoji}`]: hasReacted ? arrayRemove(user.uid) : arrayUnion(user.uid),
      });
    } catch {
      setError('Não foi possível atualizar a reação.');
    }
  };

  const togglePin = async (msg: ChatMessage) => {
    const msgRef = doc(db, 'dms', conversation.id, 'messages', msg.id);
    const nextPinned = !msg.pinned;
    try {
      await updateDoc(msgRef, {
        pinned: nextPinned,
        pinnedAt: nextPinned ? serverTimestamp() : null,
        pinnedBy: nextPinned ? user.uid : null,
      });
    } catch {
      setError('Não foi possível fixar ou desafixar a mensagem.');
    }
  };

  const scrollToMessage = (messageId: string) => {
    setShowPinned(false);
    setSearchQuery('');
    window.setTimeout(() => {
      const el = messageRefs.current[messageId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('highlightFlash');
        window.setTimeout(() => el.classList.remove('highlightFlash'), 1600);
      }
    }, 60);
  };

  const pinnedMessages = useMemo(() => messages.filter(m => m.pinned), [messages]);

  const displayedMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(m => {
      const inText = m.text?.toLowerCase().includes(q);
      const inAuthor =
        m.authorName?.toLowerCase().includes(q) || m.authorUsername?.toLowerCase().includes(q);
      const inAttachment = m.attachments?.some(a => a.name?.toLowerCase().includes(q));
      return Boolean(inText || inAuthor || inAttachment);
    });
  }, [messages, searchQuery]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null || !otherUsername) return [];
    if (
      otherUsername.toLowerCase().includes(mentionQuery) ||
      otherName.toLowerCase().includes(mentionQuery)
    ) {
      return [{ uid: otherId, username: otherUsername, displayName: otherName, photoURL: otherPhotoURL }];
    }
    return [];
  }, [mentionQuery, otherId, otherUsername, otherName, otherPhotoURL]);

  return (
    <div className="dmChatShell">
      <div className="chat">
        <header className="chatHeader">
          <MessageCircle />
          <Avatar name={otherName} src={otherPhotoURL} className="dmAvatar" />
          <b>{otherName}</b>

          <div className="headerTools push">
            {searchOpen ? (
              <div className="chatSearchBox">
                <Search size={14} />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar na conversa…"
                  aria-label="Buscar mensagens na conversa"
                />
                <button
                  type="button"
                  aria-label="Fechar busca"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                >
                  <X size={14} />
                </button>
                <Kbd keys={['esc']} className="searchKbdHint" />
              </div>
            ) : (
              <button
                type="button"
                className="iconButton"
                title="Buscar mensagens"
                aria-label="Buscar mensagens"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={18} />
              </button>
            )}

            <button
              type="button"
              className={`iconButton pinHeaderBtn ${showPinned ? 'active' : ''}`}
              title="Mensagens fixadas"
              aria-label="Mensagens fixadas"
              onClick={() => setShowPinned(v => !v)}
            >
              <Pin size={18} />
              {pinnedMessages.length > 0 && (
                <Badge variant="info" size="sm" className="pinCount">
                  {pinnedMessages.length}
                </Badge>
              )}
            </button>

            <button
              type="button"
              className="iconButton callAction"
              title="Chamada de voz"
              aria-label="Iniciar chamada de voz"
              onClick={() => void startCall('audio')}
            >
              <Phone size={18} />
            </button>

            <button
              type="button"
              className="iconButton callAction"
              title="Chamada de vídeo"
              aria-label="Iniciar chamada de vídeo"
              onClick={() => void startCall('video')}
            >
              <Video size={18} />
            </button>
          </div>
        </header>

        {call?.status === 'ringing' && call.callerId !== user.uid && !isCallStale(call) && (
          <div className="incomingCallBanner">
            <span>
              {call.kind === 'video' ? 'Chamada de vídeo' : 'Chamada de voz'} de {otherName}
            </span>
            <button className="primary" onClick={() => void answerCall()}>
              Atender
            </button>
            <button
              className="secondary"
              onClick={() =>
                void updateDoc(doc(db, 'dms', conversation.id), {
                  'activeCall.status': 'declined',
                }).catch(() => setError('Não foi possível recusar a chamada.'))
              }
            >
              Recusar
            </button>
          </div>
        )}

        {call?.status === 'ringing' && call.callerId === user.uid && (
          <div className="incomingCallBanner">
            <span>Chamando {otherName}…</span>
            <button className="secondary" onClick={() => void cancelOutgoingCall()}>
              Cancelar
            </button>
          </div>
        )}

        {showPinned && (
          <section className="pinnedDrawer" aria-label="Mensagens fixadas">
            <div className="pinnedDrawerHeader">
              <b>
                <Pin size={14} /> Mensagens fixadas ({pinnedMessages.length})
              </b>
              <button type="button" onClick={() => setShowPinned(false)} aria-label="Fechar fixados">
                <X size={16} />
              </button>
            </div>
            {pinnedMessages.length === 0 ? (
              <p className="muted">Nenhuma mensagem fixada nesta conversa.</p>
            ) : (
              <div className="pinnedList">
                {pinnedMessages.map(pm => (
                  <div key={pm.id} className="pinnedCard">
                    <div className="pinnedCardMeta">
                      <b>{pm.authorName || pm.authorUsername}</b>
                      <small>
                        {pm.createdAt?.toDate().toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </small>
                      <button
                        type="button"
                        className="textButton push"
                        onClick={() => scrollToMessage(pm.id)}
                      >
                        Ir para
                      </button>
                      <button
                        type="button"
                        className="iconButton"
                        title="Desafixar"
                        onClick={() => void togglePin(pm)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <p>{pm.text || (pm.attachments?.length ? '[Anexo]' : '')}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {searchQuery.trim() && (
          <div className="searchFilterBanner">
            <span>
              {displayedMessages.length} resultado(s) para <b>"{searchQuery.trim()}"</b>
            </span>
            <button type="button" className="textButton" onClick={() => setSearchQuery('')}>
              Limpar filtro
            </button>
          </div>
        )}

        <div className="messages">
          {displayedMessages.length === 0 && !searchQuery.trim() && (
            <div className="dmWelcome">
              <Avatar name={otherName} src={otherPhotoURL} className="dmAvatar" />
              <BlurReveal as="h2" className="dmWelcomeTitle">
                {otherName}
              </BlurReveal>
              <p>Esta é a sua conversa direta com @{otherUsername || otherName}.</p>
            </div>
          )}

          {displayedMessages.map(m => {
            const username =
              m.authorUsername || (m.authorId === user.uid ? profile.username : otherUsername) || '';
            const author = m.authorName || username || otherName;
            const authorPhoto =
              m.authorPhoto || (m.authorId === user.uid ? profile.photoURL : otherPhotoURL);
            const isMentioned = Boolean(m.mentions?.includes(user.uid));
            const reactionEntries = Object.entries(m.reactions || {}).filter(
              ([, uids]) => Array.isArray(uids) && uids.length > 0
            );

            return (
              <motion.article
                key={m.id}
                ref={el => {
                  messageRefs.current[m.id] = el;
                }}
                initial="hidden"
                animate="visible"
                variants={fadeUp(Boolean(reducedMotion))}
                className={`message ${isMentioned ? 'mentionedMessage' : ''} ${
                  m.pinned ? 'pinnedMessage' : ''
                }`}
              >
                <Avatar name={username || author} src={authorPhoto} />
                <div className="messageBody">
                  <div className="messageMeta">
                    <button
                      type="button"
                      className="messageAuthor"
                      onClick={() =>
                        setSelectedProfile({
                          uid: m.authorId,
                          name: author,
                          username,
                          photo: authorPhoto,
                        })
                      }
                      aria-label={`Ver perfil de ${username ? `@${username}` : author}`}
                    >
                      {username ? `@${username}` : author}
                    </button>
                    <time>
                      {m.createdAt?.toDate().toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                    {m.pinned && (
                      <span className="pinnedTag" title="Mensagem fixada">
                        <Pin size={11} /> Fixada
                      </span>
                    )}
                  </div>

                  {m.text && <p>{renderTextWithMentions(m.text, profile.username)}</p>}
                  <MessageAttachments attachments={m.attachments} />

                  {reactionEntries.length > 0 && (
                    <div className="messageReactions">
                      {reactionEntries.map(([emoji, uids]) => {
                        const active = uids.includes(user.uid);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            className={`reactionChip ${active ? 'active' : ''}`}
                            onClick={() => void toggleReaction(m, emoji)}
                          >
                            <span>{emoji}</span>
                            <small>{uids.length}</small>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="messageActions">
                  <EmojiPicker mode="reaction" onSelect={emoji => void toggleReaction(m, emoji)} />
                  <button
                    type="button"
                    className={`msgActionBtn ${m.pinned ? 'active' : ''}`}
                    title={m.pinned ? 'Desafixar mensagem' : 'Fixar mensagem'}
                    aria-label={m.pinned ? 'Desafixar mensagem' : 'Fixar mensagem'}
                    onClick={() => void togglePin(m)}
                  >
                    <Pin size={15} />
                  </button>
                </div>
              </motion.article>
            );
          })}
          <div ref={end} />
        </div>

        {otherTyping && (
          <div className="typingIndicator" role="status" aria-live="polite">
            <span className="typingDots">
              <i />
              <i />
              <i />
            </span>
            {otherName} está a escrever…
          </div>
        )}

        {error && <div className="chatError">{error}</div>}

        {files.length > 0 && (
          <div className="selectedFiles">
            {files.map((file, index) => (
              <span className="fileChip" key={`${file.name}-${index}`}>
                {file.type.startsWith('video/')
                  ? 'Vídeo'
                  : file.type.startsWith('audio/')
                    ? 'Áudio'
                    : 'Imagem'}
                : {file.name}
                <button
                  type="button"
                  aria-label={`Remover ${file.name}`}
                  onClick={() => setFiles(current => current.filter((_, i) => i !== index))}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="composerWrapper">
          <div className="composerHint" aria-hidden="true">
            <Kbd keys={['enter']} /> enviar
          </div>
          {mentionCandidates.length > 0 && (
            <div className="mentionSuggestions" role="listbox" aria-label="Mencionar utilizador">
              {mentionCandidates.map(member => (
                <button
                  key={member.uid}
                  type="button"
                  className="mentionOption"
                  onClick={() => insertMention(member.username)}
                >
                  <Avatar name={member.displayName} src={member.photoURL} className="dmAvatar" />
                  <b>{member.displayName}</b>
                  <small>@{member.username}</small>
                </button>
              ))}
            </div>
          )}

          <form className="composer" onSubmit={send}>
            <input
              ref={filePicker}
              hidden
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"
              onChange={addFiles}
            />
            <button
              type="button"
              title="Anexar foto ou vídeo"
              aria-label="Anexar foto ou vídeo"
              disabled={sending}
              onClick={() => filePicker.current?.click()}
            >
              <Paperclip />
            </button>

            <input
              ref={inputRef}
              value={text}
              onChange={e => handleTextChange(e.target.value)}
              placeholder={`Enviar mensagem para @${otherUsername || otherName}`}
              aria-label="Mensagem direta"
            />

            <VoiceRecorder disabled={sending} onSendAudio={sendVoiceNote} onError={setError} />
            <GifPicker user={user} onSelect={sendGif} />
            <EmojiPicker mode="composer" onSelect={insertEmoji} />

            <button
              className="sendButton"
              title={sending ? 'Enviando…' : 'Enviar'}
              disabled={sending || (!text.trim() && !files.length)}
            >
              {sending ? <Spinner size={16} label="Enviando mensagem" /> : <Send />}
            </button>
          </form>
        </div>

        {selectedProfile && (
          <UserProfileDialog
            uid={selectedProfile.uid}
            fallbackName={selectedProfile.name}
            fallbackUsername={selectedProfile.username}
            fallbackPhoto={selectedProfile.photo}
            onClose={() => setSelectedProfile(null)}
          />
        )}
      </div>
    </div>
  );
}