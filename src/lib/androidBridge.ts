import { useEffect, useState } from 'react';

type AndroidCallBridgeApi = {
  setCallActive?: (active: boolean) => void;
};

type AndroidScreenBridgeApi = {
  requestScreenShare?: () => void;
  stopScreenShare?: () => void;
};

type CaptureVideoTrack = MediaStreamTrack & {
  requestFrame?: () => void;
};

declare global {
  interface Window {
    AndroidCallBridge?: AndroidCallBridgeApi;
    AndroidScreenBridge?: AndroidScreenBridgeApi;
    __onAndroidScreenFrame?: (dataUrl: string) => void;
  }
}

export function setAndroidCallActive(active: boolean): void {
  try {
    window.AndroidCallBridge?.setCallActive?.(active);
  } catch {
    /* ignorar fora do app Android */
  }
}

export function useAndroidPip(): boolean {
  const [isPip, setIsPip] = useState(false);

  useEffect(() => {
    const handlePipChange = (event: Event) => {
      const active = Boolean((event as CustomEvent<boolean>).detail);
      setIsPip(active);
    };

    window.addEventListener('android-pip-change', handlePipChange);
    return () => window.removeEventListener('android-pip-change', handlePipChange);
  }, []);

  return isPip;
}

export function isAndroidNativeScreenShare(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.AndroidScreenBridge?.requestScreenShare === 'function'
  );
}

let activeCanvasStream: MediaStream | null = null;
let activeCanvasElement: HTMLCanvasElement | null = null;
let messageCleanup: (() => void) | null = null;

export function startAndroidScreenShare(): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const bridge = window.AndroidScreenBridge;
    if (!bridge?.requestScreenShare) {
      reject(new Error('Ponte nativa de ecrã indisponível.'));
      return;
    }

    stopAndroidScreenShare();

    const onResult = (event: Event) => {
      window.removeEventListener('android-screen-share-result', onResult);
      const detail = (event as CustomEvent<{ granted?: boolean; reason?: string }>).detail;
      if (!detail?.granted) {
        const err = new Error(detail?.reason || 'Permissão de partilha de ecrã recusada.');
        err.name = 'NotAllowedError';
        reject(err);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 848;
      canvas.style.position = 'fixed';
      canvas.style.right = '0';
      canvas.style.bottom = '0';
      canvas.style.width = '2px';
      canvas.style.height = '2px';
      canvas.style.opacity = '0.01';
      canvas.style.pointerEvents = 'none';
      canvas.style.zIndex = '9999';
      document.body.appendChild(canvas);
      activeCanvasElement = canvas;

      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
      if (ctx) {
        ctx.fillStyle = '#1e1f22';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffffff';
        ctx.font = '20px sans-serif';
        ctx.fillText('A aguardar captura de ecrã...', 24, 60);
      }

      let streamStarted = false;
      let videoTrack: CaptureVideoTrack | null = null;
      let hasDrawnFrame = false;

      const finalizeStream = () => {
        if (streamStarted) return;
        streamStarted = true;
        const stream = (
          canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }
        ).captureStream(15);
        videoTrack = (stream.getVideoTracks()[0] as CaptureVideoTrack) || null;
        if (videoTrack) {
          videoTrack.contentHint = 'detail';
          videoTrack.requestFrame?.();
        }
        activeCanvasStream = stream;
        resolve(stream);
      };

      const fallbackTimer = window.setTimeout(finalizeStream, 1000);

      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const alignedW = Math.max(16, Math.floor(img.naturalWidth / 16) * 16);
          const alignedH = Math.max(16, Math.floor(img.naturalHeight / 16) * 16);

          if (!streamStarted && (canvas.width !== alignedW || canvas.height !== alignedH)) {
            canvas.width = alignedW;
            canvas.height = alignedH;
          }

          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          hasDrawnFrame = true;

          if (!streamStarted) {
            window.clearTimeout(fallbackTimer);
            finalizeStream();
          } else {
            videoTrack?.requestFrame?.();
          }
        }
      };

      window.__onAndroidScreenFrame = (dataUrl: string) => {
        img.src = dataUrl;
      };

      const keepAliveTimer = window.setInterval(() => {
        if (hasDrawnFrame && img.complete && img.naturalWidth > 0) {
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          videoTrack?.requestFrame?.();
        }
      }, 250);

      messageCleanup = () => {
        window.clearTimeout(fallbackTimer);
        window.clearInterval(keepAliveTimer);
        delete window.__onAndroidScreenFrame;
      };
    };

    window.addEventListener('android-screen-share-result', onResult);
    bridge.requestScreenShare();
  });
}

export function stopAndroidScreenShare(): void {
  try {
    window.AndroidScreenBridge?.stopScreenShare?.();
  } catch {
    /* ignorar */
  }
  if (messageCleanup) {
    messageCleanup();
    messageCleanup = null;
  }
  if (activeCanvasStream) {
    activeCanvasStream.getTracks().forEach(track => track.stop());
    activeCanvasStream = null;
  }
  if (activeCanvasElement) {
    activeCanvasElement.remove();
    activeCanvasElement = null;
  }
}
