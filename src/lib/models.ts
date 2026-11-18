import type { Timestamp } from 'firebase/firestore';

export interface Profile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  photoURL: string | null;
  photoPath?: string;
  status: 'online' | 'idle' | 'dnd' | 'offline';
  bio?: string;
  createdAt: Timestamp;
}

export interface Server {
  id: string;
  name: string;
  iconURL?: string;
  iconPath?: string;
  ownerId: string;
  memberIds: string[];
  adminIds?: string[];
  inviteCode?: string;
  createdAt: Timestamp;
}

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: 'text' | 'voice';
  category: string;
  position: number;
  lastMessageAt?: Timestamp;
  lastMessageSenderId?: string;
  lastMessagePreview?: string;
  lastMessageId?: string;
  lastMessageMentions?: string[];
}

export interface MessageAttachment {
  url: string;
  path: string;
  name: string;
  contentType: string;
  size: number;
  durationSec?: number;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername?: string;
  authorPhoto?: string | null;
  text: string;
  attachments?: MessageAttachment[];
  reactions?: Record<string, string[]>;
  mentions?: string[];
  pinned?: boolean;
  pinnedAt?: Timestamp;
  pinnedBy?: string;
  createdAt: Timestamp;
}

export interface ActiveCallSession {
  roomId: string;
  title: string;
  subtitle?: string;
  kind: 'server' | 'dm';
  serverId?: string;
  channelId?: string;
  conversationId?: string;
  callId?: string;
  initialVideo: boolean;
  minimized: boolean;
}