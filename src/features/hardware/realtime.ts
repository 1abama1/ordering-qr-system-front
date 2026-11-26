import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRealtime } from '../realtime/context';
import { createDirtySync } from '../realtime/sync';
import { boardKey, hardwareKey } from './api';
import { parseFrame, statusEventSchema } from './schemas';

export function useHardwareStatusSync() {
  const { staffTransport } = useRealtime();
  const qc = useQueryClient();
  const [ack, setAck] = useState<typeof staffTransport>();
  useEffect(() => {
    if (!staffTransport) return;
    const sync = createDirtySync(
      () => qc.invalidateQueries({ queryKey: hardwareKey }),
      () => {},
    );
    const observations = createDirtySync(
      () =>
        qc.invalidateQueries({
          queryKey: hardwareKey,
          predicate: (query) =>
            ['devices', 'diagnostics'].includes(String(query.queryKey[2])),
        }),
      () => {},
    );
    const close = staffTransport.subscribe(
      '/topic/hardware/status',
      (body) => {
        const event = parseFrame(statusEventSchema, body);
        if (event?.type === 'DEVICE_STATUS') void observations.request();
        if (event?.type === 'COMMAND_STATUS') void sync.request();
      },
      () => {
        setAck(staffTransport);
        void sync.request();
      },
      () => setAck(undefined),
    );
    return () => {
      close();
      sync.dispose();
      observations.dispose();
    };
  }, [staffTransport, qc]);
  return (
    !!staffTransport && ack === staffTransport && staffTransport.available()
  );
}

export function invalidateDeliveries(qc: ReturnType<typeof useQueryClient>) {
  return qc.invalidateQueries({ queryKey: boardKey });
}
