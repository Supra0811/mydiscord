import { useEffect, useState } from 'react';

type AndroidCallBridgeApi = {
  setCallActive?: (active: boolean) => void;
};

declare global {
  interface Window {
    AndroidCallBridge?: AndroidCallBridgeApi;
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
