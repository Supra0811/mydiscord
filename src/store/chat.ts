import { create } from 'zustand';
import type { Channel, Server } from '../lib/models';
type State={server:Server|null;channel:Channel|null;setServer:(server:Server|null)=>void;setChannel:(channel:Channel|null)=>void};
export const useChatStore=create<State>(set=>({server:null,channel:null,setServer:server=>set({server,channel:null}),setChannel:channel=>set({channel})}));
