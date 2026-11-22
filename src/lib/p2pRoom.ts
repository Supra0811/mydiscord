import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { muteNotificationSounds, unmuteNotificationSounds } from './notificationSounds';
import {
  isAndroidNativeScreenShare,
  startAndroidScreenShare,
  stopAndroidScreenShare,
} from './androidBridge';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
];

const PEER_STALE_MS = 45_000;
const PEER_HEARTBEAT_MS = 15_000;
const VOLUMES_STORAGE_KEY = 'p2p-peer-volumes';

export interface P2PParticipant {
  uid: string;
  sessionId: string;
  displayName: string;
  photoURL: string | null;
  isLocal: boolean;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  isSpeaking: boolean;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  volume: number; // 0 a 200 (%)
}

type RemotePeerDoc = {
  uid: string;
  sessionId: string;
  displayName: string;
  photoURL: string | null;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  cameraStreamId?: string;
  screenStreamId?: string;
  heartbeatAt?: unknown;
};

type SignalDoc = {
  fromUid: string;
  fromSessionId: string;
  toUid: string;
  toSessionId: string;
  type: 'offer' | 'answer' | 'candidate' | 'renegotiate';
  payload?: string;
};

type PeerConnectionBundle = {
  pc: RTCPeerConnection;
  remoteUid: string;
  remoteSessionId: string;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  remoteVideoStreams: MediaStream[];
  audioElement: HTMLAudioElement | null;
  gainNode: GainNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  pendingCandidates: RTCIceCandidateInit[];
};

function createByteArray(length: number) {
  return new Uint8Array(length);
}

type ByteArray = ReturnType<typeof createByteArray>;

type AnalyserEntry = {
  analyser: AnalyserNode;
  data: ByteArray;
};

type PeerConnectionMap = Map<string, PeerConnectionBundle>;
type AnalyserMap = Map<string, AnalyserEntry>;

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

function loadStoredVolumes(): Record<string, number> {
  try {
    const raw = localStorage.getItem(VOLUMES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveStoredVolumes(volumes: Record<string, number>) {
  try {
    localStorage.setItem(VOLUMES_STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    /* ignorar erro de quota */
  }
}

export function useP2PRoom({
  roomId,
  userId,
  displayName,
  photoURL,
  initialVideo,
}: {
  roomId: string;
  userId: string;
  displayName: string;
  photoURL: string | null;
  initialVideo: boolean;
}) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [error, setError] = useState('');
  const [controlError, setControlError] = useState('');

  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isCameraEnabled, setIsCameraEnabled] = useState(false);
  const [isScreenShareEnabled, setIsScreenShareEnabled] = useState(false);

  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteDocs, setRemoteDocs] = useState<Record<string, RemotePeerDoc>>({});
  const [speakingMap, setSpeakingMap] = useState<Record<string, boolean>>({});
  const [volumes, setVolumes] = useState<Record<string, number>>(() => loadStoredVolumes());
  const [, setStreamsVersion] = useState(0);

  const sessionIdRef = useRef<string>(crypto.randomUUID());
  const connectionsRef = useRef(new Map() as PeerConnectionMap);
  const remoteDocsRef = useRef<Record<string, RemotePeerDoc>>({});
  remoteDocsRef.current = remoteDocs;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef(new Map() as AnalyserMap);

  const localMicTrackRef = useRef<MediaStreamTrack | null>(null);
  const localCamTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenAudioTrackRef = useRef<MediaStreamTrack | null>(null);

  const cameraStreamIdRef = useRef<string>(`cam-${sessionIdRef.current}`);
  const screenStreamIdRef = useRef<string>(`scr-${sessionIdRef.current}`);
  const localCamContainerRef = useRef<MediaStream | null>(null);
  const localScreenContainerRef = useRef<MediaStream | null>(null);

  const micBeforeDeafenRef = useRef<boolean>(true);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const isMicRef = useRef(isMicEnabled);
  const isDeafRef = useRef(isDeafened);
  const isCamRef = useRef(isCameraEnabled);
  const isScreenRef = useRef(isScreenShareEnabled);
  const volumesRef = useRef(volumes);

  isMicRef.current = isMicEnabled;
  isDeafRef.current = isDeafened;
  isCamRef.current = isCameraEnabled;
  isScreenRef.current = isScreenShareEnabled;
  volumesRef.current = volumes;

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const registerAnalyser = useCallback(
    (id: string, stream: MediaStream) => {
      const ctx = ensureAudioContext();
      if (!ctx || !stream.getAudioTracks().length) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analysersRef.current.set(id, {
          analyser,
          data: createByteArray(analyser.frequencyBinCount),
        });
      } catch {
        /* ignorar falha de analyser */
      }
    },
    [ensureAudioContext]
  );

  const syncLocalPresence = useCallback(async () => {
    try {
      await setDoc(
        doc(db, 'voiceRooms', roomId, 'peers', userId),
        {
          uid: userId,
          sessionId: sessionIdRef.current,
          displayName,
          photoURL: photoURL || null,
          muted: !isMicRef.current,
          deafened: isDeafRef.current,
          cameraOn: Boolean(isCamRef.current && localCamTrackRef.current?.readyState === 'live'),
          screenSharing: Boolean(isScreenRef.current && localScreenTrackRef.current?.readyState === 'live'),
          cameraStreamId: cameraStreamIdRef.current,
          screenStreamId: screenStreamIdRef.current,
          heartbeatAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      /* erro transitório de rede */
    }
  }, [roomId, userId, displayName, photoURL]);

  const sendSignal = useCallback(
    async (toUid: string, toSessionId: string, type: SignalDoc['type'], payload?: unknown) => {
      await addDoc(collection(db, 'voiceRooms', roomId, 'signals'), {
        fromUid: userId,
        fromSessionId: sessionIdRef.current,
        toUid,
        toSessionId,
        type,
        ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
        createdAt: serverTimestamp(),
      });
    },
    [roomId, userId]
  );

  const isInitiatorFor = useCallback(
    (remoteUid: string, remoteSessionId: string) => {
      return `${userId}:${sessionIdRef.current}` < `${remoteUid}:${remoteSessionId}`;
    },
    [userId]
  );

  const createOfferForBundle = useCallback(
    async (bundle: PeerConnectionBundle) => {
      let attempts = 0;
      while (bundle.pc.signalingState !== 'stable' && attempts < 15) {
        await new Promise(r => setTimeout(r, 100));
        attempts += 1;
      }
      if (bundle.pc.signalingState !== 'stable') return;

      const offer = await bundle.pc.createOffer();
      await bundle.pc.setLocalDescription(offer);
      await sendSignal(bundle.remoteUid, bundle.remoteSessionId, 'offer', bundle.pc.localDescription);
    },
    [sendSignal]
  );

  const triggerRenegotiationAll = useCallback(async () => {
    for (const bundle of connectionsRef.current.values()) {
      try {
        await createOfferForBundle(bundle);
      } catch {
        /* ignorar falha pontual durante renegociação */
      }
    }
  }, [createOfferForBundle]);

  const attachLocalTracksToPc = useCallback((pc: RTCPeerConnection) => {
    if (!localCamContainerRef.current) {
      localCamContainerRef.current = new MediaStream();
      cameraStreamIdRef.current = localCamContainerRef.current.id;
    }
    if (!localScreenContainerRef.current) {
      localScreenContainerRef.current = new MediaStream();
      screenStreamIdRef.current = localScreenContainerRef.current.id;
    }

    if (localMicTrackRef.current) {
      pc.addTrack(localMicTrackRef.current, localCamContainerRef.current);
    }
    if (localCamTrackRef.current) {
      pc.addTrack(localCamTrackRef.current, localCamContainerRef.current);
    }
    if (localScreenTrackRef.current) {
      pc.addTrack(localScreenTrackRef.current, localScreenContainerRef.current);
    }
    if (localScreenAudioTrackRef.current) {
      pc.addTrack(localScreenAudioTrackRef.current, localScreenContainerRef.current);
    }
  }, []);

  const destroyPeerBundle = useCallback((remoteUid: string) => {
    const bundle = connectionsRef.current.get(remoteUid);
    if (!bundle) return;
    connectionsRef.current.delete(remoteUid);
    analysersRef.current.delete(remoteUid);
    try {
      bundle.sourceNode?.disconnect();
      bundle.gainNode?.disconnect();
    } catch {
      /* já desconectado */
    }
    if (bundle.audioElement) {
      bundle.audioElement.pause();
      bundle.audioElement.srcObject = null;
    }
    bundle.pc.onicecandidate = null;
    bundle.pc.ontrack = null;
    bundle.pc.onconnectionstatechange = null;
    bundle.pc.close();
    setStreamsVersion(v => v + 1);
  }, []);

  const classifyRemoteStreams = useCallback(
    (bundle: PeerConnectionBundle, remoteDoc?: RemotePeerDoc) => {
      const receivingTrackIds = new Set<string>();

      for (const transceiver of bundle.pc.getTransceivers()) {
        const dir = transceiver.currentDirection ?? transceiver.direction;
        if (dir !== 'recvonly' && dir !== 'sendrecv') continue;

        const track = transceiver.receiver.track;
        if (track && track.kind === 'video' && track.readyState === 'live') {
          receivingTrackIds.add(track.id);
          const exists = bundle.remoteVideoStreams.some(s =>
            s.getVideoTracks().some(t => t.id === track.id)
          );
          if (!exists) {
            bundle.remoteVideoStreams.push(new MediaStream([track]));
          }
        }
      }

      const aliveStreams = bundle.remoteVideoStreams.filter(stream =>
        stream
          .getVideoTracks()
          .some(t => t.readyState === 'live' && receivingTrackIds.has(t.id))
      );
      bundle.remoteVideoStreams = aliveStreams;

      const pickPreferred = (streams: MediaStream[]): MediaStream | null => {
        if (!streams.length) return null;
        return (
          streams.find(s => s.getVideoTracks().some(t => !t.muted)) ||
          streams[0] ||
          null
        );
      };

      const prevCamId = bundle.cameraStream?.id || null;
      const prevScreenId = bundle.screenStream?.id || null;

      if (!remoteDoc || aliveStreams.length === 0) {
        if (!remoteDoc?.cameraOn) bundle.cameraStream = null;
        if (!remoteDoc?.screenSharing) bundle.screenStream = null;
      } else if (remoteDoc.screenSharing && !remoteDoc.cameraOn) {
        bundle.cameraStream = null;
        const byScreenId = remoteDoc.screenStreamId
          ? aliveStreams.find(s => s.id === remoteDoc.screenStreamId)
          : undefined;
        bundle.screenStream = byScreenId || pickPreferred(aliveStreams);
      } else if (remoteDoc.cameraOn && !remoteDoc.screenSharing) {
        bundle.screenStream = null;
        const byCamId = remoteDoc.cameraStreamId
          ? aliveStreams.find(s => s.id === remoteDoc.cameraStreamId)
          : undefined;
        bundle.cameraStream = byCamId || pickPreferred(aliveStreams);
      } else if (remoteDoc.cameraOn && remoteDoc.screenSharing) {
        const byScreenId = remoteDoc.screenStreamId
          ? aliveStreams.find(s => s.id === remoteDoc.screenStreamId)
          : undefined;
        const byCamId = remoteDoc.cameraStreamId
          ? aliveStreams.find(s => s.id === remoteDoc.cameraStreamId)
          : undefined;

        if (byScreenId) {
          bundle.screenStream = byScreenId;
          bundle.cameraStream = pickPreferred(
            aliveStreams.filter(s => s.id !== byScreenId.id)
          );
        } else if (byCamId) {
          bundle.cameraStream = byCamId;
          bundle.screenStream = pickPreferred(
            aliveStreams.filter(s => s.id !== byCamId.id)
          );
        } else {
          bundle.cameraStream = aliveStreams[0] || null;
          bundle.screenStream = aliveStreams[1] || null;
        }
      } else {
        bundle.cameraStream = null;
        bundle.screenStream = null;
      }

      const nextCamId = bundle.cameraStream?.id || null;
      const nextScreenId = bundle.screenStream?.id || null;
      if (prevCamId !== nextCamId || prevScreenId !== nextScreenId) {
        setStreamsVersion(v => v + 1);
      }
    },
    []
  );

  const getOrCreatePeerBundle = useCallback(
    (remote: RemotePeerDoc): PeerConnectionBundle => {
      const existing = connectionsRef.current.get(remote.uid);
      if (existing && existing.remoteSessionId === remote.sessionId) {
        return existing;
      }
      if (existing) {
        destroyPeerBundle(remote.uid);
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const bundle: PeerConnectionBundle = {
        pc,
        remoteUid: remote.uid,
        remoteSessionId: remote.sessionId,
        cameraStream: null,
        screenStream: null,
        remoteVideoStreams: [],
        audioElement: null,
        gainNode: null,
        sourceNode: null,
        pendingCandidates: [],
      };

      attachLocalTracksToPc(pc);

      pc.onicecandidate = event => {
        if (event.candidate) {
          void sendSignal(
            remote.uid,
            remote.sessionId,
            'candidate',
            event.candidate.toJSON()
          ).catch(() => undefined);
        }
      };

      pc.ontrack = event => {
        const dir = event.transceiver?.currentDirection ?? event.transceiver?.direction;
        if (dir === 'sendonly' || dir === 'inactive') return;

        const track = event.track;
        const incomingStream = event.streams[0] || new MediaStream([track]);
        const latestDoc = remoteDocsRef.current[remote.uid] || remote;

        if (track.kind === 'audio') {
          const audioStream = new MediaStream([track]);
          if (!bundle.audioElement) {
            const el = document.createElement('audio');
            el.autoplay = true;
            el.setAttribute('playsinline', 'true');
            el.muted = true;
            bundle.audioElement = el;
          }
          bundle.audioElement.srcObject = audioStream;
          void bundle.audioElement.play().catch(() => undefined);

          const ctx = ensureAudioContext();
          if (ctx) {
            try {
              bundle.sourceNode?.disconnect();
              bundle.gainNode?.disconnect();
              const source = ctx.createMediaStreamSource(audioStream);
              const gain = ctx.createGain();
              const pct = volumesRef.current[remote.uid] ?? 100;
              gain.gain.value = isDeafRef.current ? 0 : pct / 100;
              source.connect(gain);
              gain.connect(ctx.destination);
              bundle.sourceNode = source;
              bundle.gainNode = gain;
            } catch {
              if (bundle.audioElement) {
                bundle.audioElement.muted = isDeafRef.current;
                bundle.audioElement.volume = Math.min(
                  1,
                  (volumesRef.current[remote.uid] ?? 100) / 100
                );
              }
            }
          }
          registerAnalyser(remote.uid, audioStream);
        } else if (track.kind === 'video') {
          const existingIdx = bundle.remoteVideoStreams.findIndex(
            s => s.id === incomingStream.id || s.getVideoTracks().some(t => t.id === track.id)
          );
          if (existingIdx >= 0) {
            bundle.remoteVideoStreams[existingIdx] = incomingStream;
          } else {
            bundle.remoteVideoStreams.push(incomingStream);
          }

          classifyRemoteStreams(bundle, remoteDocsRef.current[remote.uid] || latestDoc);

          track.onended = () => {
            bundle.remoteVideoStreams = bundle.remoteVideoStreams.filter(
              s => s.id !== incomingStream.id && !s.getVideoTracks().some(t => t.id === track.id)
            );
            classifyRemoteStreams(bundle, remoteDocsRef.current[remote.uid] || latestDoc);
            setStreamsVersion(v => v + 1);
          };
          track.onmute = () => setStreamsVersion(v => v + 1);
          track.onunmute = () => {
            classifyRemoteStreams(bundle, remoteDocsRef.current[remote.uid] || latestDoc);
            setStreamsVersion(v => v + 1);
          };
        }

        setStreamsVersion(v => v + 1);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          if (isInitiatorFor(remote.uid, remote.sessionId)) {
            void createOfferForBundle(bundle).catch(() => undefined);
          }
        }
      };

      connectionsRef.current.set(remote.uid, bundle);
      return bundle;
    },
    [
      attachLocalTracksToPc,
      classifyRemoteStreams,
      destroyPeerBundle,
      ensureAudioContext,
      isInitiatorFor,
      registerAnalyser,
      sendSignal,
    ]
  );

  // Inicializa microfone (e câmara inicial, se pedido) e regista presença na sala
  useEffect(() => {
    let cancelled = false;
    muteNotificationSounds();

    const start = async () => {
      try {
        setConnecting(true);
        setError('');

        localCamContainerRef.current = new MediaStream();
        cameraStreamIdRef.current = localCamContainerRef.current.id;
        localScreenContainerRef.current = new MediaStream();
        screenStreamIdRef.current = localScreenContainerRef.current.id;

        const media = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: initialVideo ? { facingMode: facingModeRef.current } : false,
        });

        if (cancelled) {
          media.getTracks().forEach(t => t.stop());
          return;
        }

        const audioTrack = media.getAudioTracks()[0] || null;
        if (audioTrack) {
          localMicTrackRef.current = audioTrack;
          setIsMicEnabled(true);
          registerAnalyser(userId, new MediaStream([audioTrack]));
        }

        const videoTrack = media.getVideoTracks()[0] || null;
        if (videoTrack) {
          localCamTrackRef.current = videoTrack;
          localCamContainerRef.current.addTrack(videoTrack);
          setIsCameraEnabled(true);
          setLocalCameraStream(new MediaStream([videoTrack]));
        }

        await setDoc(doc(db, 'voiceRooms', roomId, 'peers', userId), {
          uid: userId,
          sessionId: sessionIdRef.current,
          displayName,
          photoURL: photoURL || null,
          muted: false,
          deafened: false,
          cameraOn: Boolean(videoTrack),
          screenSharing: false,
          cameraStreamId: cameraStreamIdRef.current,
          screenStreamId: screenStreamIdRef.current,
          joinedAt: serverTimestamp(),
          heartbeatAt: serverTimestamp(),
        });

        if (!cancelled) {
          setConnected(true);
          setConnecting(false);
        }
      } catch (cause) {
        if (!cancelled) {
          setConnecting(false);
          setError(formatMediaError(cause));
        }
      }
    };

    void start();

    const handleBeforeUnload = () => {
      void deleteDoc(doc(db, 'voiceRooms', roomId, 'peers', userId)).catch(() => undefined);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      cancelled = true;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      unmuteNotificationSounds();

      localMicTrackRef.current?.stop();
      localCamTrackRef.current?.stop();
      localScreenTrackRef.current?.stop();
      localScreenAudioTrackRef.current?.stop();
      localMicTrackRef.current = null;
      localCamTrackRef.current = null;
      localScreenTrackRef.current = null;
      localScreenAudioTrackRef.current = null;

      for (const uid of Array.from(connectionsRef.current.keys())) {
        destroyPeerBundle(uid);
      }
      analysersRef.current.clear();

      void deleteDoc(doc(db, 'voiceRooms', roomId, 'peers', userId)).catch(() => undefined);
      void getDocs(
        query(collection(db, 'voiceRooms', roomId, 'signals'), where('toUid', '==', userId))
      )
        .then(snap => Promise.all(snap.docs.map(d => deleteDoc(d.ref).catch(() => undefined))))
        .catch(() => undefined);
    };
  }, [roomId, userId, initialVideo, destroyPeerBundle, registerAnalyser]);

  // Heartbeat periódico da presença na sala
  useEffect(() => {
    if (!connected) return;
    const timer = window.setInterval(() => {
      void syncLocalPresence();
    }, PEER_HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [connected, syncLocalPresence]);

  useEffect(() => {
    if (!connected) return;
    const timer = window.setInterval(() => {
      for (const [uid, bundle] of connectionsRef.current.entries()) {
        classifyRemoteStreams(bundle, remoteDocsRef.current[uid]);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [connected, classifyRemoteStreams]);

  // Subscreve peers da sala e inicia conexões WebRTC com novos participantes
  useEffect(() => {
    if (!connected) return;
    return onSnapshot(collection(db, 'voiceRooms', roomId, 'peers'), snapshot => {
      const now = Date.now();
      const activeRemotes: Record<string, RemotePeerDoc> = {};

      for (const peerDoc of snapshot.docs) {
        const data = peerDoc.data() as RemotePeerDoc;
        if (!data.uid || data.uid === userId) continue;
        const lastBeat = tsMillis(data.heartbeatAt);
        if (lastBeat > 0 && now - lastBeat > PEER_STALE_MS) continue;
        activeRemotes[data.uid] = data;
      }

      setRemoteDocs(activeRemotes);

      for (const existingUid of Array.from(connectionsRef.current.keys())) {
        if (!activeRemotes[existingUid]) {
          destroyPeerBundle(existingUid);
        }
      }

      for (const remote of Object.values(activeRemotes)) {
        const hadBundle =
          connectionsRef.current.has(remote.uid) &&
          connectionsRef.current.get(remote.uid)?.remoteSessionId === remote.sessionId;
        const bundle = getOrCreatePeerBundle(remote);

        classifyRemoteStreams(bundle, remote);

        if (!hadBundle && isInitiatorFor(remote.uid, remote.sessionId)) {
          void createOfferForBundle(bundle).catch(() => undefined);
        }
      }
    });
  }, [
    connected,
    roomId,
    userId,
    destroyPeerBundle,
    getOrCreatePeerBundle,
    classifyRemoteStreams,
    isInitiatorFor,
    createOfferForBundle,
  ]);

  // Subscreve sinais WebRTC endereçados ao utilizador atual
  useEffect(() => {
    if (!connected) return;
    const q = query(collection(db, 'voiceRooms', roomId, 'signals'), where('toUid', '==', userId));
    return onSnapshot(q, snapshot => {
      for (const change of snapshot.docChanges()) {
        if (change.type !== 'added') continue;
        const signal = change.doc.data() as SignalDoc;
        void deleteDoc(change.doc.ref).catch(() => undefined);

        if (signal.toSessionId && signal.toSessionId !== sessionIdRef.current) continue;

        const remoteInfo: RemotePeerDoc = remoteDocsRef.current[signal.fromUid] || {
          uid: signal.fromUid,
          sessionId: signal.fromSessionId,
          displayName: 'Participante',
          photoURL: null,
          muted: false,
          deafened: false,
          cameraOn: false,
          screenSharing: false,
        };
        const bundle = getOrCreatePeerBundle(remoteInfo);

        void (async () => {
          try {
            if (signal.type === 'renegotiate') {
              if (isInitiatorFor(signal.fromUid, signal.fromSessionId)) {
                await createOfferForBundle(bundle);
              }
            } else if (signal.type === 'offer' && signal.payload) {
              const desc = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
              const isPolite = !isInitiatorFor(signal.fromUid, signal.fromSessionId);
              if (bundle.pc.signalingState !== 'stable') {
                if (!isPolite) return;
                await bundle.pc.setLocalDescription({ type: 'rollback' });
              }
              await bundle.pc.setRemoteDescription(new RTCSessionDescription(desc));
              for (const cand of bundle.pendingCandidates) {
                await bundle.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
              }
              bundle.pendingCandidates = [];
              const answer = await bundle.pc.createAnswer();
              await bundle.pc.setLocalDescription(answer);
              await sendSignal(
                signal.fromUid,
                signal.fromSessionId,
                'answer',
                bundle.pc.localDescription
              );
            } else if (signal.type === 'answer' && signal.payload) {
              if (bundle.pc.signalingState === 'have-local-offer') {
                const desc = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
                await bundle.pc.setRemoteDescription(new RTCSessionDescription(desc));
                for (const cand of bundle.pendingCandidates) {
                  await bundle.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
                }
                bundle.pendingCandidates = [];
              }
            } else if (signal.type === 'candidate' && signal.payload) {
              const cand = JSON.parse(signal.payload) as RTCIceCandidateInit;
              if (bundle.pc.remoteDescription) {
                await bundle.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
              } else {
                bundle.pendingCandidates.push(cand);
              }
            }
          } catch {
            /* erro transitório de sinalização */
          }
        })();
      }
    });
  }, [
    connected,
    roomId,
    userId,
    getOrCreatePeerBundle,
    isInitiatorFor,
    createOfferForBundle,
    sendSignal,
  ]);

  // Monitor de nível de áudio para indicar quem está a falar
  useEffect(() => {
    if (!connected) return;
    const timer = window.setInterval(() => {
      const next: Record<string, boolean> = {};
      for (const [id, entry] of analysersRef.current.entries()) {
        if (id === userId && !isMicRef.current) {
          next[id] = false;
          continue;
        }
        if (id !== userId && isDeafRef.current) {
          next[id] = false;
          continue;
        }
        entry.analyser.getByteFrequencyData(entry.data);
        let sum = 0;
        for (let i = 0; i < entry.data.length; i++) sum += entry.data[i];
        const avg = sum / entry.data.length;
        next[id] = avg > 14;
      }
      setSpeakingMap(prev => {
        const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
        for (const k of keys) {
          if (Boolean(prev[k]) !== Boolean(next[k])) return next;
        }
        return prev;
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [connected, userId]);

  const toggleMic = useCallback(async () => {
    setControlError('');
    const nextMic = !isMicRef.current;
    if (localMicTrackRef.current) {
      localMicTrackRef.current.enabled = nextMic;
    }
    setIsMicEnabled(nextMic);
    isMicRef.current = nextMic;

    if (nextMic && isDeafRef.current) {
      setIsDeafened(false);
      isDeafRef.current = false;
      for (const [uid, bundle] of connectionsRef.current.entries()) {
        const pct = volumesRef.current[uid] ?? 100;
        if (bundle.gainNode) bundle.gainNode.gain.value = pct / 100;
      }
    }
    await syncLocalPresence();
  }, [syncLocalPresence]);

  const toggleDeafen = useCallback(async () => {
    setControlError('');
    const nextDeaf = !isDeafRef.current;
    setIsDeafened(nextDeaf);
    isDeafRef.current = nextDeaf;

    if (nextDeaf) {
      micBeforeDeafenRef.current = isMicRef.current;
      if (localMicTrackRef.current) localMicTrackRef.current.enabled = false;
      setIsMicEnabled(false);
      isMicRef.current = false;
      for (const bundle of connectionsRef.current.values()) {
        if (bundle.gainNode) bundle.gainNode.gain.value = 0;
        if (bundle.audioElement && !bundle.gainNode) bundle.audioElement.muted = true;
      }
    } else {
      const restoreMic = micBeforeDeafenRef.current;
      if (localMicTrackRef.current) localMicTrackRef.current.enabled = restoreMic;
      setIsMicEnabled(restoreMic);
      isMicRef.current = restoreMic;
      for (const [uid, bundle] of connectionsRef.current.entries()) {
        const pct = volumesRef.current[uid] ?? 100;
        if (bundle.gainNode) bundle.gainNode.gain.value = pct / 100;
        if (bundle.audioElement && !bundle.gainNode) {
          bundle.audioElement.muted = false;
          bundle.audioElement.volume = Math.min(1, pct / 100);
        }
      }
    }
    await syncLocalPresence();
  }, [syncLocalPresence]);

  const toggleCamera = useCallback(async () => {
    try {
      setControlError('');
      if (isCamRef.current) {
        const oldTrack = localCamTrackRef.current;
        if (oldTrack) {
          localCamContainerRef.current?.removeTrack(oldTrack);
          for (const bundle of connectionsRef.current.values()) {
            const sender = bundle.pc.getSenders().find(s => s.track === oldTrack);
            if (sender) bundle.pc.removeTrack(sender);
          }
          oldTrack.stop();
        }
        localCamTrackRef.current = null;
        setLocalCameraStream(null);
        setIsCameraEnabled(false);
        isCamRef.current = false;
        await syncLocalPresence();
        await triggerRenegotiationAll();
      } else {
        const camMedia = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facingModeRef.current },
        });
        const track = camMedia.getVideoTracks()[0];
        if (!track) return;
        localCamTrackRef.current = track;
        if (!localCamContainerRef.current) {
          localCamContainerRef.current = new MediaStream();
          cameraStreamIdRef.current = localCamContainerRef.current.id;
        }
        localCamContainerRef.current.addTrack(track);
        for (const bundle of connectionsRef.current.values()) {
          bundle.pc.addTrack(track, localCamContainerRef.current);
        }
        setLocalCameraStream(new MediaStream([track]));
        setIsCameraEnabled(true);
        isCamRef.current = true;
        await syncLocalPresence();
        await triggerRenegotiationAll();
      }
    } catch (cause) {
      setControlError(formatMediaError(cause));
    }
  }, [syncLocalPresence, triggerRenegotiationAll]);

  const switchCamera = useCallback(async () => {
    try {
      setControlError('');
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(d => d.kind === 'videoinput');
      let constraints: MediaTrackConstraints;

      if (cameras.length >= 2 && localCamTrackRef.current) {
        const currentId = localCamTrackRef.current.getSettings().deviceId;
        const idx = cameras.findIndex(c => c.deviceId === currentId);
        const next = cameras[(idx + 1) % cameras.length] ?? cameras[0];
        constraints = { deviceId: { exact: next.deviceId } };
      } else {
        facingModeRef.current = facingModeRef.current === 'environment' ? 'user' : 'environment';
        constraints = { facingMode: facingModeRef.current };
      }

      const newMedia = await navigator.mediaDevices.getUserMedia({ video: constraints });
      const newTrack = newMedia.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTrack = localCamTrackRef.current;
      if (oldTrack) {
        localCamContainerRef.current?.removeTrack(oldTrack);
        for (const bundle of connectionsRef.current.values()) {
          const sender = bundle.pc.getSenders().find(s => s.track === oldTrack);
          if (sender) await sender.replaceTrack(newTrack);
        }
        oldTrack.stop();
      } else {
        if (!localCamContainerRef.current) {
          localCamContainerRef.current = new MediaStream();
          cameraStreamIdRef.current = localCamContainerRef.current.id;
        }
        localCamContainerRef.current.addTrack(newTrack);
        for (const bundle of connectionsRef.current.values()) {
          bundle.pc.addTrack(newTrack, localCamContainerRef.current);
        }
        await triggerRenegotiationAll();
      }

      localCamTrackRef.current = newTrack;
      if (oldTrack) localCamContainerRef.current?.addTrack(newTrack);
      setLocalCameraStream(new MediaStream([newTrack]));
      setIsCameraEnabled(true);
      isCamRef.current = true;
      await syncLocalPresence();
    } catch (cause) {
      setControlError(formatMediaError(cause));
    }
  }, [syncLocalPresence, triggerRenegotiationAll]);

  const stopScreenShareInternal = useCallback(async () => {
    if (isAndroidNativeScreenShare()) {
      stopAndroidScreenShare();
    }
    const oldVideo = localScreenTrackRef.current;
    const oldAudio = localScreenAudioTrackRef.current;
    for (const bundle of connectionsRef.current.values()) {
      for (const sender of bundle.pc.getSenders()) {
        if (sender.track && (sender.track === oldVideo || sender.track === oldAudio)) {
          bundle.pc.removeTrack(sender);
        }
      }
    }
    if (oldVideo) {
      localScreenContainerRef.current?.removeTrack(oldVideo);
      oldVideo.onended = null;
      oldVideo.stop();
    }
    if (oldAudio) {
      localScreenContainerRef.current?.removeTrack(oldAudio);
      oldAudio.stop();
    }
    localScreenTrackRef.current = null;
    localScreenAudioTrackRef.current = null;
    setLocalScreenStream(null);
    setIsScreenShareEnabled(false);
    isScreenRef.current = false;
    await syncLocalPresence();
    await triggerRenegotiationAll();
  }, [syncLocalPresence, triggerRenegotiationAll]);

  const toggleScreenShare = useCallback(async () => {
    try {
      setControlError('');
      if (isScreenRef.current) {
        await stopScreenShareInternal();
      } else {
        let displayMedia: MediaStream;

        const screenConstraints: DisplayMediaStreamOptions = {
          video: {
            width: { ideal: 1920, max: 1920 },
            height: { ideal: 1080, max: 1080 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: true,
        };

        if (isAndroidNativeScreenShare()) {
          displayMedia = await startAndroidScreenShare();
        } else {
          if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
            setControlError('Este navegador não suporta partilha de ecrã.');
            return;
          }
          try {
            displayMedia = await navigator.mediaDevices.getDisplayMedia(screenConstraints);
          } catch (err) {
            if (
              err instanceof Error &&
              (err.name === 'NotAllowedError' || err.name === 'AbortError')
            ) {
              throw err;
            }
            displayMedia = await navigator.mediaDevices.getDisplayMedia({
              video: screenConstraints.video,
              audio: false,
            });
          }
        }

        const videoTrack = displayMedia.getVideoTracks()[0];
        if (!videoTrack) return;
        videoTrack.contentHint = 'detail';
        const audioTrack = displayMedia.getAudioTracks()[0] || null;

        localScreenTrackRef.current = videoTrack;
        localScreenAudioTrackRef.current = audioTrack;

        if (!localScreenContainerRef.current) {
          localScreenContainerRef.current = new MediaStream();
          screenStreamIdRef.current = localScreenContainerRef.current.id;
        }
        localScreenContainerRef.current.addTrack(videoTrack);
        if (audioTrack) localScreenContainerRef.current.addTrack(audioTrack);

        for (const bundle of connectionsRef.current.values()) {
          const transceiver = bundle.pc.addTransceiver(videoTrack, {
            direction: 'sendonly',
            streams: [localScreenContainerRef.current],
            sendEncodings: [{ maxBitrate: 1_500_000, maxFramerate: 30 }],
          });
          if (audioTrack) {
            bundle.pc.addTransceiver(audioTrack, {
              direction: 'sendonly',
              streams: [localScreenContainerRef.current],
            });
          }

          if (
            isAndroidNativeScreenShare() &&
            typeof RTCRtpSender !== 'undefined' &&
            'getCapabilities' in RTCRtpSender
          ) {
            const caps = RTCRtpSender.getCapabilities?.('video');
            if (caps?.codecs && 'setCodecPreferences' in transceiver) {
              const vp8 = caps.codecs.filter(c => c.mimeType.toLowerCase() === 'video/vp8');
              const rest = caps.codecs.filter(c => c.mimeType.toLowerCase() !== 'video/vp8');
              if (vp8.length > 0) {
                try {
                  transceiver.setCodecPreferences([...vp8, ...rest]);
                } catch {
                  /* ignorar se não suportado */
                }
              }
            }
          }
        }

        const handleNativeStop = () => {
          window.removeEventListener('android-screen-share-stopped', handleNativeStop);
          void stopScreenShareInternal();
        };
        window.addEventListener('android-screen-share-stopped', handleNativeStop);

        videoTrack.onended = () => {
          window.removeEventListener('android-screen-share-stopped', handleNativeStop);
          void stopScreenShareInternal();
        };

        setLocalScreenStream(new MediaStream([videoTrack]));
        setIsScreenShareEnabled(true);
        isScreenRef.current = true;
        await syncLocalPresence();
        await triggerRenegotiationAll();
      }
    } catch (cause) {
      setControlError(formatMediaError(cause));
    }
  }, [stopScreenShareInternal, syncLocalPresence, triggerRenegotiationAll]);

  const setPeerVolume = useCallback((remoteUid: string, percent: number) => {
    const clamped = Math.max(0, Math.min(200, Math.round(percent)));
    setVolumes(prev => {
      const next = { ...prev, [remoteUid]: clamped };
      saveStoredVolumes(next);
      return next;
    });
    const bundle = connectionsRef.current.get(remoteUid);
    if (bundle) {
      if (bundle.gainNode) {
        bundle.gainNode.gain.value = isDeafRef.current ? 0 : clamped / 100;
      } else if (bundle.audioElement) {
        bundle.audioElement.volume = Math.min(1, clamped / 100);
      }
    }
  }, []);

  const localParticipant: P2PParticipant = {
    uid: userId,
    sessionId: sessionIdRef.current,
    displayName,
    photoURL,
    isLocal: true,
    muted: !isMicEnabled,
    deafened: isDeafened,
    cameraOn: isCameraEnabled,
    screenSharing: isScreenShareEnabled,
    isSpeaking: Boolean(speakingMap[userId]),
    cameraStream: localCameraStream,
    screenStream: localScreenStream,
    volume: 100,
  };

  const remoteParticipants: P2PParticipant[] = Object.values(remoteDocs).map(docItem => {
    const bundle = connectionsRef.current.get(docItem.uid);
    return {
      uid: docItem.uid,
      sessionId: docItem.sessionId,
      displayName: docItem.displayName || 'Participante',
      photoURL: docItem.photoURL || null,
      isLocal: false,
      muted: Boolean(docItem.muted),
      deafened: Boolean(docItem.deafened),
      cameraOn: Boolean(docItem.cameraOn),
      screenSharing: Boolean(docItem.screenSharing),
      isSpeaking: Boolean(speakingMap[docItem.uid]),
      cameraStream: bundle?.cameraStream || null,
      screenStream: bundle?.screenStream || null,
      volume: volumes[docItem.uid] ?? 100,
    };
  });

  return {
    connected,
    connecting,
    error,
    controlError,
    localParticipant,
    remoteParticipants,
    isMicEnabled,
    isDeafened,
    isCameraEnabled,
    isScreenShareEnabled,
    toggleMic,
    toggleDeafen,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
    setPeerVolume,
  };
}

export function formatMediaError(cause: unknown): string {
  const name = cause instanceof Error ? cause.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Permita o acesso ao microfone, câmara ou partilha de ecrã no navegador.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Não encontrei o dispositivo de áudio ou vídeo solicitado.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'O dispositivo está a ser utilizado por outra aplicação.';
  }
  return cause instanceof Error ? cause.message : 'Falha ao controlar o dispositivo de mídia.';
}


