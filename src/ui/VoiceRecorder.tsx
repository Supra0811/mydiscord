import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Trash2 } from 'lucide-react';

const MAX_RECORDING_SEC = 120;

function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
  ];
  for (const item of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(item.mimeType)) {
      return item;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceRecorder({
  disabled,
  onSendAudio,
  onError,
}: {
  disabled?: boolean;
  onSendAudio: (file: File, durationSec: number) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [uploading, setUploading] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const actionRef = useRef<'send' | 'cancel'>('cancel');
  const durationRef = useRef(0);
  const extRef = useRef('webm');

  const cleanupMedia = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      actionRef.current = 'cancel';
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      cleanupMedia();
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setSeconds(prev => {
        const next = prev + 1;
        durationRef.current = next;
        if (next >= MAX_RECORDING_SEC) {
          actionRef.current = 'send';
          recorderRef.current?.stop();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const startRecording = async () => {
    if (disabled || recording || uploading) return;
    try {
      onError('');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mimeType, ext } = pickSupportedAudioMime();
      extRef.current = ext;

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      durationRef.current = 0;
      actionRef.current = 'cancel';

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const action = actionRef.current;
        const recordedDuration = Math.max(1, durationRef.current);
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });

        setRecording(false);
        setSeconds(0);
        cleanupMedia();

        if (action === 'send' && blob.size > 0) {
          const file = new File([blob], `mensagem-voz-${Date.now()}.${extRef.current}`, {
            type: finalMime,
          });
          setUploading(true);
          void onSendAudio(file, recordedDuration)
            .catch(err => onError(err instanceof Error ? err.message : 'Falha ao enviar áudio.'))
            .finally(() => setUploading(false));
        }
      };

      streamRef.current = stream;
      recorderRef.current = recorder;
      recorder.start(250);
      setSeconds(0);
      setRecording(true);
    } catch {
      cleanupMedia();
      onError('Permita o acesso ao microfone para gravar mensagens de voz.');
    }
  };

  const cancelRecording = () => {
    actionRef.current = 'cancel';
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      setRecording(false);
      cleanupMedia();
    }
  };

  const finishAndSend = () => {
    actionRef.current = 'send';
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  if (!recording) {
    return (
      <button
        type="button"
        title={uploading ? 'Enviando áudio…' : 'Gravar mensagem de voz'}
        aria-label="Gravar mensagem de voz"
        disabled={disabled || uploading}
        onClick={() => void startRecording()}
      >
        <Mic />
      </button>
    );
  }

  return (
    <div className="voiceRecorderBar" role="status" aria-live="polite">
      <span className="recordingPulse" />
      <span className="recordingTimer">{formatDuration(seconds)}</span>
      <button
        type="button"
        className="recCancelBtn"
        title="Cancelar gravação"
        aria-label="Cancelar gravação"
        onClick={cancelRecording}
      >
        <Trash2 size={16} />
      </button>
      <button
        type="button"
        className="recSendBtn"
        title="Enviar mensagem de voz"
        aria-label="Enviar mensagem de voz"
        onClick={finishAndSend}
      >
        <Send size={16} />
      </button>
    </div>
  );
}