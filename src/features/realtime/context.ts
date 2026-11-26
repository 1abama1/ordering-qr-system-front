import { createContext, useContext } from 'react';
export type ConnectionState = 'connecting' | 'live' | 'degraded' | 'offline';
export interface StaffTransport {
  browserId: string;
  available(): boolean;
  subscribe(
    destination: string,
    message: (body: string) => void,
    ready: () => void,
    timeout: () => void,
  ): () => void;
}
export const RealtimeContext = createContext<{
  state: ConnectionState;
  retry: () => void;
  staffTransport?: StaffTransport;
}>({ state: 'connecting', retry: () => {} });
export const useRealtime = () => useContext(RealtimeContext);
