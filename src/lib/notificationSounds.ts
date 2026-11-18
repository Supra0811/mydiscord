const VOLUME_STORAGE_KEY = 'chat-notification-volume';
const DEFAULT_VOLUME = 0.85; // Volume padrão (~85% com compressão dinâmica)

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let compressor: DynamicsCompressorNode | null = null;

let isMutedByCall = false;
let ringtoneTimer: number | null = null;
let activeRingtoneKey: string | null = null;

function getStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (!raw) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
  } catch {
    /* ignorar erro de storage */
  }
  return DEFAULT_VOLUME;
}

export function getNotificationVolume(): number {
  return getStoredVolume();
}

export function setNotificationVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(1, volume));
  try {
    localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
  } catch {
    /* ignorar erro de storage */
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setValueAtTime(clamped, audioCtx.currentTime);
  }
}

function getAudioGraph(): { ctx: AudioContext; output: AudioNode } | null {
  if (typeof window === 'undefined') return null;

  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;

    audioCtx = new Ctx();

    // Compressor para maximizar a altura percebida sem clipar nos altifalantes
    compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
    compressor.knee.setValueAtTime(12, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(8, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.16, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(getStoredVolume(), audioCtx.currentTime);

    masterGain.connect(compressor);
    compressor.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }

  return masterGain ? { ctx: audioCtx, output: masterGain } : null;
}

/**
 * Toca uma nota encorpada com harmónico superior para cortar bem em colunas pequenas.
 */
function playLayeredTone(
  ctx: AudioContext,
  output: AudioNode,
  {
    frequency,
    startTime,
    duration,
    peakGain = 0.72,
    overtoneRatio = 2,
    overtoneGain = 0.28,
  }: {
    frequency: number;
    startTime: number;
    duration: number;
    peakGain?: number;
    overtoneRatio?: number;
    overtoneGain?: number;
  }
) {
  // Corpo principal (onda triangular rica em harmónicos médios)
  const mainOsc = ctx.createOscillator();
  const mainGain = ctx.createGain();
  mainOsc.type = 'triangle';
  mainOsc.frequency.setValueAtTime(frequency, startTime);

  mainGain.gain.setValueAtTime(0.0001, startTime);
  mainGain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.01);
  mainGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  mainOsc.connect(mainGain);
  mainGain.connect(output);
  mainOsc.start(startTime);
  mainOsc.stop(startTime + duration + 0.02);

  // Brilho superior (oitava acima para clareza)
  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(frequency * overtoneRatio, startTime);

  subGain.gain.setValueAtTime(0.0001, startTime);
  subGain.gain.exponentialRampToValueAtTime(peakGain * overtoneGain, startTime + 0.008);
  subGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.8);

  subOsc.connect(subGain);
  subGain.connect(output);
  subOsc.start(startTime);
  subOsc.stop(startTime + duration + 0.02);
}

/**
 * Desbloqueia o AudioContext na primeira interação do utilizador com a página.
 */
export function enableNotificationAudio(): () => void {
  const unlock = () => {
    const graph = getAudioGraph();
    if (graph && graph.ctx.state === 'running') {
      cleanup();
    }
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });

  return cleanup;
}

export function muteNotificationSounds(): void {
  isMutedByCall = true;
  stopIncomingCallRingtone();
}

export function unmuteNotificationSounds(): void {
  isMutedByCall = false;
}

/**
 * Toque de nova mensagem (duplo "pop" cristalino estilo Discord).
 */
export function playMessageNotification(force = false): void {
  if (isMutedByCall && !force) return;
  const graph = getAudioGraph();
  if (!graph) return;

  const { ctx, output } = graph;
  const now = ctx.currentTime + 0.01;

  // Nota 1: B5 (987.77 Hz) -> Nota 2: E6 (1318.51 Hz)
  playLayeredTone(ctx, output, {
    frequency: 987.77,
    startTime: now,
    duration: 0.13,
    peakGain: 0.78,
  });

  playLayeredTone(ctx, output, {
    frequency: 1318.51,
    startTime: now + 0.095,
    duration: 0.22,
    peakGain: 0.85,
  });
}

/**
 * Executa uma frase melódica do toque de chamada recebida.
 */
function playRingtonePhrase(ctx: AudioContext, output: AudioNode): void {
  const now = ctx.currentTime + 0.02;
  // Padrão melódico rítmico e bem audível (E5 - G5 - B5 - E6 - B5)
  const notes = [
    { freq: 659.25, offset: 0.0, dur: 0.16, gain: 0.82 },
    { freq: 783.99, offset: 0.16, dur: 0.16, gain: 0.85 },
    { freq: 987.77, offset: 0.32, dur: 0.18, gain: 0.88 },
    { freq: 1318.51, offset: 0.52, dur: 0.28, gain: 0.92 },
    { freq: 987.77, offset: 0.84, dur: 0.24, gain: 0.84 },
    { freq: 1318.51, offset: 1.12, dur: 0.36, gain: 0.92 },
  ];

  for (const n of notes) {
    playLayeredTone(ctx, output, {
      frequency: n.freq,
      startTime: now + n.offset,
      duration: n.dur,
      peakGain: n.gain,
      overtoneRatio: 2,
      overtoneGain: 0.32,
    });
  }
}

/**
 * Inicia o toque contínuo de chamada recebida até ser atendida, recusada ou cancelada.
 */
export function startIncomingCallRingtone(callKey = 'default'): void {
  if (isMutedByCall) return;
  if (ringtoneTimer !== null && activeRingtoneKey === callKey) return;

  stopIncomingCallRingtone();
  activeRingtoneKey = callKey;

  const trigger = () => {
    if (isMutedByCall) {
      stopIncomingCallRingtone();
      return;
    }
    const graph = getAudioGraph();
    if (!graph) return;
    playRingtonePhrase(graph.ctx, graph.output);
  };

  trigger();
  ringtoneTimer = window.setInterval(trigger, 2300);
}

/**
 * Para imediatamente o toque de chamada recebida.
 */
export function stopIncomingCallRingtone(): void {
  if (ringtoneTimer !== null) {
    window.clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
  activeRingtoneKey = null;
}

/**
 * Pré-visualiza ambos os sons (botão de auscultadores no rodapé do perfil).
 */
export function testNotificationSounds(): void {
  const graph = getAudioGraph();
  if (!graph) return;

  playMessageNotification(true);
  window.setTimeout(() => {
    const g = getAudioGraph();
    if (g) playRingtonePhrase(g.ctx, g.output);
  }, 550);
}