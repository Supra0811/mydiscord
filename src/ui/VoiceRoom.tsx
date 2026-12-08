import { useEffect, useRef, useState } from 'react';
import {
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ActiveCallSession, Profile } from '../lib/models';
import { useP2PRoom, type P2PParticipant } from '../lib/p2pRoom';
import { Avatar } from './Avatar';
import { BarsSpinner } from '../components/spellui/bars-spinner';
import { useAndroidPip } from '../lib/androidBridge';

type VisualTile = {
  id: string;
  kind: 'participant' | 'screen';
  participant: P2PParticipant;
  stream: MediaStream | null;
};

export function VoiceRoom({
  session,
  user,
  profile,
  onToggleMinimize,
  onLeave,
}: {
  session: ActiveCallSession;
  user: User;
  profile: Profile;
  onToggleMinimize: () => void;
  onLeave: () => void;
}) {
  const isPip = useAndroidPip();
  const {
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
  } = useP2PRoom({
    roomId: session.roomId,
    userId: user.uid,
    displayName: profile.displayName || profile.username,
    photoURL: profile.photoURL,
    initialVideo: session.initialVideo,
  });

  const [maximizedTileId, setMaximizedTileId] = useState<string | null>(null);

  const allParticipants = [localParticipant, ...remoteParticipants];
  const activeSpeaker = allParticipants.find(p => p.isSpeaking);

  // Constrói mosaicos de partilha de ecrã + cartões de cada participante
  const tiles: VisualTile[] = [];
  for (const participant of allParticipants) {
    if (participant.screenStream) {
      tiles.push({
        id: `${participant.uid}-screen`,
        kind: 'screen',
        participant,
        stream: participant.screenStream,
      });
    }
    tiles.push({
      id: `${participant.uid}-cam`,
      kind: 'participant',
      participant,
      stream: participant.cameraStream,
    });
  }

  const maximizedTile = tiles.find(t => t.id === maximizedTileId) || null;
  const gridTiles = maximizedTile ? tiles.filter(t => t.id !== maximizedTile.id) : tiles;

  const toggleMaximize = (tileId: string) => {
    setMaximizedTileId(prev => (prev === tileId ? null : tileId));
  };

  // Modo Mini-Player flutuante (canto inferior esquerdo acima do painel do utilizador)
  if (session.minimized) {
    return (
      <aside className="voiceMiniPlayer" aria-label="Chamada em curso">
        <div className="voiceMiniInfo" onClick={onToggleMinimize} role="button" tabIndex={0}>
          <div className={`voiceMiniStatusDot ${connected ? 'connected' : ''}`} />
          <div className="voiceMiniText">
            <b>{session.title}</b>
            <small>
              {connecting
                ? 'A ligar…'
                : error
                  ? 'Erro na ligação'
                  : activeSpeaker
                    ? `${activeSpeaker.displayName} a falar`
                    : `${allParticipants.length} na chamada`}
            </small>
          </div>
          <button
            type="button"
            className="iconButton"
            title="Expandir chamada"
            aria-label="Expandir chamada"
            onClick={e => {
              e.stopPropagation();
              onToggleMinimize();
            }}
          >
            <Maximize2 size={16} />
          </button>
        </div>

        <div className="voiceMiniControls">
          <button
            type="button"
            className={`miniMediaBtn ${isMicEnabled ? '' : 'off'}`}
            title={isMicEnabled ? 'Desativar microfone' : 'Ativar microfone'}
            aria-label="Alternar microfone"
            onClick={() => void toggleMic()}
          >
            {isMicEnabled ? <Mic size={16} /> : <MicOff size={16} />}
          </button>
          <button
            type="button"
            className={`miniMediaBtn ${isDeafened ? 'off' : ''}`}
            title={isDeafened ? 'Ativar áudio da chamada' : 'Ensurdecer (silenciar chamada)'}
            aria-label="Ensurdecer"
            onClick={() => void toggleDeafen()}
          >
            {isDeafened ? <HeadphoneOff size={16} /> : <Headphones size={16} />}
          </button>
          <button
            type="button"
            className="miniMediaBtn disconnect"
            title="Desligar"
            aria-label="Desligar chamada"
            onClick={onLeave}
          >
            <PhoneOff size={16} />
          </button>
        </div>
      </aside>
    );
  }

  const connectionLabel = remoteParticipants.length
    ? `Conectado com ${
        remoteParticipants.length === 1
          ? remoteParticipants[0].displayName
          : `${remoteParticipants.length} participantes`
      }`
    : 'Você está sozinho na chamada · aguardando participantes';

  return (
    <div className={`voiceRoom ${isPip ? 'pipMode' : ''}`}>
      <header className="chatHeader">
        <Video />
        <b>{session.title}</b>
        {session.subtitle && <span className="muted">{session.subtitle}</span>}
        <button
          type="button"
          className="iconButton push"
          title="Minimizar para mini-player"
          aria-label="Minimizar chamada"
          onClick={onToggleMinimize}
        >
          <Minimize2 size={18} />
        </button>
      </header>

      {error ? (
        <div className="voiceError">
          <b>Não foi possível conectar.</b>
          <p>{error}</p>
          <button className="primary" onClick={onLeave}>
            Fechar
          </button>
        </div>
      ) : connecting ? (
        <div className="voiceConnecting" role="status" aria-live="polite">
          <BarsSpinner label="A ligar a chamada" />
          <div>
            <b>A ligar a chamada…</b>
            <p>A solicitar acesso ao microfone e a estabelecer a ligação P2P.</p>
          </div>
        </div>
      ) : (
        <>
          <div
            className={`callParticipantStatus ${remoteParticipants.length ? 'connected' : 'waiting'}`}
            role="status"
            aria-live="polite"
          >
            <span className="callParticipantStatusDot" />
            {connectionLabel}
          </div>

          <div
            className={`videoGrid ${tiles.length === 1 ? 'singleTile' : ''} ${
              maximizedTile ? 'hasMaximized' : ''
            }`}
          >
            {maximizedTile && (
              <ParticipantTile
                key={`${maximizedTile.id}-max`}
                tile={maximizedTile}
                isMaximized={true}
                onToggleMaximize={() => toggleMaximize(maximizedTile.id)}
                onVolumeChange={val => setPeerVolume(maximizedTile.participant.uid, val)}
              />
            )}

            {gridTiles.map(tile => (
              <ParticipantTile
                key={tile.id}
                tile={tile}
                isMaximized={false}
                onToggleMaximize={() => toggleMaximize(tile.id)}
                onVolumeChange={val => setPeerVolume(tile.participant.uid, val)}
              />
            ))}
          </div>

          {controlError && <div className="chatError">{controlError}</div>}

          <div className="mediaControls">
            <button
              type="button"
              className={`mediaButton ${isMicEnabled ? '' : 'off'}`}
              title={isMicEnabled ? 'Desativar microfone' : 'Ativar microfone'}
              aria-label="Alternar microfone"
              onClick={() => void toggleMic()}
            >
              {isMicEnabled ? <Mic /> : <MicOff />}
            </button>

            <button
              type="button"
              className={`mediaButton ${isDeafened ? 'off' : ''}`}
              title={isDeafened ? 'Reativar som da sala' : 'Ensurdecer (silenciar sala e microfone)'}
              aria-label="Ensurdecer"
              onClick={() => void toggleDeafen()}
            >
              {isDeafened ? <HeadphoneOff /> : <Headphones />}
            </button>

            <button
              type="button"
              className={`mediaButton ${isCameraEnabled ? '' : 'off'}`}
              title={isCameraEnabled ? 'Desativar câmara' : 'Ativar câmara'}
              aria-label="Alternar câmara"
              onClick={() => void toggleCamera()}
            >
              {isCameraEnabled ? <Video /> : <VideoOff />}
            </button>

            <button
              type="button"
              className="mediaButton"
              title="Trocar câmara"
              aria-label="Alternar câmara frontal/traseira"
              onClick={() => void switchCamera()}
            >
              <SwitchCamera />
            </button>

            <button
              type="button"
              className={`mediaButton ${isScreenShareEnabled ? 'sharing' : ''}`}
              title={isScreenShareEnabled ? 'Parar partilha de ecrã' : 'Partilhar ecrã'}
              aria-label="Alternar partilha de ecrã"
              onClick={() => void toggleScreenShare()}
            >
              <MonitorUp />
            </button>

            <button
              type="button"
              className="mediaButton disconnect"
              title="Desconectar"
              aria-label="Desconectar da sala"
              onClick={onLeave}
            >
              <PhoneOff />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ParticipantTile({
  tile,
  isMaximized,
  onToggleMaximize,
  onVolumeChange,
}: {
  tile: VisualTile;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  onVolumeChange: (volume: number) => void;
}) {
  const { participant, stream, kind } = tile;
  const [hasLiveFrame, setHasLiveFrame] = useState(false);
  const hasVideoTrack = Boolean(stream && stream.getVideoTracks().length > 0);
  const showVolumeSlider = !participant.isLocal && kind === 'participant';

  useEffect(() => {
    if (!stream) {
      setHasLiveFrame(false);
      return;
    }
    const track = stream.getVideoTracks()[0];
    if (!track) {
      setHasLiveFrame(false);
      return;
    }
    setHasLiveFrame(track.readyState === 'live' && !track.muted);
    const handleMute = () => setHasLiveFrame(false);
    const handleUnmute = () => setHasLiveFrame(true);
    track.addEventListener('mute', handleMute);
    track.addEventListener('unmute', handleUnmute);
    return () => {
      track.removeEventListener('mute', handleMute);
      track.removeEventListener('unmute', handleUnmute);
    };
  }, [stream]);

  return (
    <div
      className={`videoTile ${kind === 'screen' ? 'screenTile' : ''} ${
        participant.isSpeaking ? 'speakingTile' : ''
      } ${isMaximized ? 'maximized' : ''}`}
      onClick={onToggleMaximize}
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggleMaximize();
        }
      }}
      aria-label={
        isMaximized
          ? 'Clique para restaurar a visualização em grade'
          : 'Clique para maximizar este mosaico'
      }
    >
      {hasVideoTrack && stream && (
        <StreamVideo
          stream={stream}
          muted={true}
          mirror={participant.isLocal && kind === 'participant'}
          onFrameReady={() => setHasLiveFrame(true)}
        />
      )}

      {(!hasVideoTrack || !hasLiveFrame) && (
        <div
          className="voiceAvatarCard"
          style={hasVideoTrack ? { position: 'absolute', inset: 0 } : undefined}
        >
          <Avatar
            name={participant.displayName}
            src={participant.photoURL}
            className={`voiceCardAvatar ${participant.isSpeaking ? 'speaking' : ''}`}
          />
        </div>
      )}

      {showVolumeSlider && (
        <div
          className="peerVolumeControl"
          onClick={e => e.stopPropagation()}
          onKeyDown={e => e.stopPropagation()}
          title={`Volume de ${participant.displayName}: ${participant.volume}%`}
        >
          {participant.volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={participant.volume}
            aria-label={`Volume de ${participant.displayName}`}
            onChange={e => onVolumeChange(Number(e.target.value))}
          />
          <span>{participant.volume}%</span>
        </div>
      )}

      <div className="videoName">
        <span>
          {participant.displayName}
          {participant.isLocal ? ' (Você)' : ''}
          {kind === 'screen' ? ' · ecrã' : ''}
        </span>
        {participant.muted && <MicOff size={13} className="tileBadgeIcon muted" />}
        {participant.deafened && <HeadphoneOff size={13} className="tileBadgeIcon muted" />}
      </div>
      {isMaximized && <div className="maximizeHint">Clique para restaurar</div>}
    </div>
  );
}

function StreamVideo({
  stream,
  muted,
  mirror,
  onFrameReady,
}: {
  stream: MediaStream;
  muted: boolean;
  mirror: boolean;
  onFrameReady?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onFrameReadyRef = useRef(onFrameReady);
  onFrameReadyRef.current = onFrameReady;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const resumePlayback = () => {
      if (el.paused) {
        void el.play().catch(() => undefined);
      }
      if (el.videoWidth > 0) {
        onFrameReadyRef.current?.();
      }
    };

    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    resumePlayback();

    el.addEventListener('loadeddata', resumePlayback);
    el.addEventListener('resize', resumePlayback);

    const tracks = stream.getVideoTracks();
    tracks.forEach(t => t.addEventListener('unmute', resumePlayback));

    return () => {
      el.removeEventListener('loadeddata', resumePlayback);
      el.removeEventListener('resize', resumePlayback);
      tracks.forEach(t => t.removeEventListener('unmute', resumePlayback));
    };
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={mirror ? 'mirroredVideo' : undefined}
    />
  );
}