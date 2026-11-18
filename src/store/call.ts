import { create } from 'zustand';
import type { ActiveCallSession } from '../lib/models';

type CallStore = {
  activeCall: ActiveCallSession | null;
  openCall: (session: Omit<ActiveCallSession, 'minimized'>) => void;
  setMinimized: (minimized: boolean) => void;
  closeCall: () => void;
};

export const useCallStore = create<CallStore>(set => ({
  activeCall: null,
  openCall: session => set({ activeCall: { ...session, minimized: false } }),
  setMinimized: minimized =>
    set(state => (state.activeCall ? { activeCall: { ...state.activeCall, minimized } } : state)),
  closeCall: () => set({ activeCall: null }),
}));