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
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Hash, Paperclip, Pin, Search, Send, Users, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import type { Channel, ChatMessage, MessageAttachment, Profile } from '../lib/models';
import { db } from '../lib/firebase';
import { fadeUp } from '../lib/motion';
import { Badge } from '../components/spellui/badge';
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

type TypingUser = { uid: string; name: string; updatedAt: number };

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

export function Chat({
  channel,
  user,
  profile,
  members = [],
  onToggleMembers,
}: {
  channel: Channel;
  user: User;
  profile: Profile;
  members?: Profile[];
  onToggleMembers: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<{
    uid: string;
    name: string;
    username: string;
    photo: string | null;
  } | null>(null);

  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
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

  // Limpa estados transitórios ao mudar de canal
  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setShowPinned(false);
    setMentionQuery(null);
    lastTypingSentRef.current = 0;
  }, [channel.serverId, channel.id]);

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

  // Subscreve as 200 mensagens mais recentes (desc + reverse) e marca leitura
  useEffect(() => {
    let initialized = false;
    const q = query(
      collection(db, 'servers', channel.serverId, 'channels', channel.id, 'messages'),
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
          doc(db, 'servers', channel.serverId, 'channels', channel.id, 'readStatus', user.uid),
          { lastReadAt: serverTimestamp(), lastReadMessageId: lastMessageId },
          { merge: true }
        ).catch(() => undefined);
      },
      () => setError('Não foi possível carregar as mensagens.')
    );
  }, [channel.serverId, channel.id, user.uid]);

  // Subscreve indicador "digitando…"
  useEffect(() => {
    const typingCol = collection(db, 'servers', channel.serverId, 'channels', channel.id, 'typing');
    let rawDocs: TypingUser[] = [];

    const refresh = () => {
      const now = Date.now();
      setTypingUsers(rawDocs.filter(item => item.uid !== user.uid && now - item.updatedAt < 6000));
    };

    const unsub = onSnapshot(typingCol, snap => {
      rawDocs = snap.docs.map(d => {
        const data = d.data();
        return {
          uid: d.id,
          name: String(data.name || 'Alguém'),
          updatedAt: tsMillis(data.updatedAt) || Date.now(),
        };
      });
      refresh();
    });

    const interval = window.setInterval(refresh, 2000);
    return () => {
      unsub();
      window.clearInterval(interval);
      void deleteDoc(
        doc(db, 'servers', channel.serverId, 'channels', channel.id, 'typing', user.uid)
      ).catch(() => undefined);
    };
  }, [channel.serverId, channel.id, user.uid]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      end.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, searchQuery]);

  const clearTypingStatus = () => {
    lastTypingSentRef.current = 0;
    void deleteDoc(
      doc(db, 'servers', channel.serverId, 'channels', channel.id, 'typing', user.uid)
    ).catch(() => undefined);
  };

  const handleTextChange = (value: string) => {
    setText(value);

    // Deteta autocomplete de @username no final do texto
    const match = value.match(/(?:^|\s)@([a-z0-9_]*)$/i);
    setMentionQuery(match ? match[1].toLowerCase() : null);

    if (!value.trim()) {
      clearTypingStatus();
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      void setDoc(
        doc(db, 'servers', channel.serverId, 'channels', channel.id, 'typing', user.uid),
        {
          uid: user.uid,
          name: profile.displayName || profile.username,
          updatedAt: serverTimestamp(),
        }
      ).catch(() => undefined);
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

  const resolveMentions = async (body: string): Promise<string[]> => {
    const matches = Array.from(body.matchAll(/@([a-z0-9_]{3,24})/gi)).map(m =>
      m[1].toLowerCase()
    );
    const uniqueUsernames = Array.from(new Set(matches));
    if (!uniqueUsernames.length) return [];

    const uids = new Set<string>();
    for (const uname of uniqueUsernames) {
      const localMember = members.find(m => m.username.toLowerCase() === uname);
      if (localMember) {
        uids.add(localMember.uid);
        continue;
      }
      if (uname === profile.username.toLowerCase()) {
        uids.add(user.uid);
        continue;
      }
      try {
        const snap = await getDoc(doc(db, 'usernames', uname));
        if (snap.exists() && snap.data().uid) {
          uids.add(String(snap.data().uid));
        }
      } catch {
        /* ignorar falha pontual */
      }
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
    const messageRef = doc(
      collection(db, 'servers', channel.serverId, 'channels', channel.id, 'messages')
    );

    try {
      if (files.length) {
        uploaded = await uploadMessageFiles(files, user, messageRef.id, {
          type: 'server',
          serverId: channel.serverId,
          channelId: channel.id,
        });
      }
      const mentions = await resolveMentions(body);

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

      void updateDoc(doc(db, 'servers', channel.serverId, 'channels', channel.id), {
        lastMessageAt: serverTimestamp(),
        lastMessageSenderId: user.uid,
        lastMessageId: messageRef.id,
        lastMessagePreview: body || (files.length ? 'Foto ou vídeo' : 'Anexo'),
        lastMessageMentions: mentions,
      }).catch(cause => console.warn('Channel activity could not be updated.', cause));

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
    const messageRef = doc(
      collection(db, 'servers', channel.serverId, 'channels', channel.id, 'messages')
    );
    const uploaded = await uploadMessageFiles([file], user, messageRef.id, {
      type: 'server',
      serverId: channel.serverId,
      channelId: channel.id,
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

    void updateDoc(doc(db, 'servers', channel.serverId, 'channels', channel.id), {
      lastMessageAt: serverTimestamp(),
      lastMessageSenderId: user.uid,
      lastMessageId: messageRef.id,
      lastMessagePreview: 'Mensagem de voz',
      lastMessageMentions: [],
    }).catch(() => undefined);
  };

  const sendGif = async (gif: GiphyGif) => {
    const messageRef = doc(
      collection(db, 'servers', channel.serverId, 'channels', channel.id, 'messages')
    );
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
    void updateDoc(doc(db, 'servers', channel.serverId, 'channels', channel.id), {
      lastMessageAt: serverTimestamp(),
      lastMessageSenderId: user.uid,
      lastMessageId: messageRef.id,
      lastMessagePreview: 'GIF',
      lastMessageMentions: [],
    }).catch(cause => console.warn('Channel activity could not be updated.', cause));
  };

  const toggleReaction = async (msg: ChatMessage, emoji: string) => {
    const currentUsers = msg.reactions?.[emoji] || [];
    const hasReacted = currentUsers.includes(user.uid);
    const msgRef = doc(
      db,
      'servers',
      channel.serverId,
      'channels',
      channel.id,
      'messages',
      msg.id
    );
    try {
      await updateDoc(msgRef, {
        [`reactions.${emoji}`]: hasReacted ? arrayRemove(user.uid) : arrayUnion(user.uid),
      });
    } catch {
      setError('Não foi possível atualizar a reação.');
    }
  };

  const togglePin = async (msg: ChatMessage) => {
    const msgRef = doc(
      db,
      'servers',
      channel.serverId,
      'channels',
      channel.id,
      'messages',
      msg.id
    );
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
    if (mentionQuery === null) return [];
    const pool = members.length ? members : [profile];
    return pool
      .filter(
        m =>
          m.username.toLowerCase().includes(mentionQuery) ||
          m.displayName.toLowerCase().includes(mentionQuery)
      )
      .slice(0, 6);
  }, [mentionQuery, members, profile]);

  const typingLabel =
    typingUsers.length === 1
      ? `${typingUsers[0].name} está a escrever…`
      : typingUsers.length === 2
        ? `${typingUsers[0].name} e ${typingUsers[1].name} estão a escrever…`
        : typingUsers.length > 2
          ? 'Várias pessoas estão a escrever…'
          : '';

  return (
    <div className="chat">
      <header className="chatHeader">
        <Hash />
        <b>{channel.name}</b>
        <span className="headerDivider" />
        <span className="muted headerTopic">Bem-vindo a #{channel.name}!</span>

        <div className="headerTools push">
          {searchOpen ? (
            <div className="chatSearchBox">
              <Search size={14} />
              <input
                autoFocus
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar no canal…"
                aria-label="Buscar mensagens no canal"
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
            className="iconButton"
            title="Mostrar membros"
            aria-label="Mostrar membros"
            onClick={onToggleMembers}
          >
            <Users size={18} />
          </button>
        </div>
      </header>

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
            <p className="muted">Nenhuma mensagem fixada neste canal.</p>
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
        {displayedMessages.map(m => {
          const username = m.authorUsername || (m.authorId === user.uid ? profile.username : '');
          const name = m.authorName || username || 'Usuário';
          const photo = m.authorPhoto || null;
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
              <Avatar name={username || name} src={photo} />
              <div className="messageBody">
                <div className="messageMeta">
                  <button
                    type="button"
                    className="messageAuthor"
                    onClick={() => setSelectedProfile({ uid: m.authorId, name, username, photo })}
                    aria-label={`Ver perfil de ${username ? `@${username}` : name}`}
                  >
                    {username ? `@${username}` : name}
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

      {typingLabel && (
        <div className="typingIndicator" role="status" aria-live="polite">
          <span className="typingDots">
            <i />
            <i />
            <i />
          </span>
          {typingLabel}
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
          <div className="mentionSuggestions" role="listbox" aria-label="Mencionar membro">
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
            placeholder={`Conversar em #${channel.name} (use @ para mencionar)`}
            aria-label="Mensagem"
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
  );
}