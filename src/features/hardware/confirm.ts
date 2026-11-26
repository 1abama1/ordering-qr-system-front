import { useCallback, useRef, useState } from 'react';
import { hardwareError } from './api';

export interface ActionPrompt {
  key: string;
  title: string;
  description: string;
  confirmLabel: string;
  disabled?: string;
  run(): Promise<unknown>;
}
export function useConfirmAction() {
  const [prompt, setPrompt] = useState<ActionPrompt>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const inProgress = useRef(false);
  const close = useCallback(() => {
    if (inProgress.current) return;
    setPrompt(undefined);
    setError(undefined);
  }, []);
  const open = useCallback((next: ActionPrompt) => {
    if (inProgress.current) return;
    setError(undefined);
    setPrompt(next);
  }, []);
  function submit(current: ActionPrompt | undefined) {
    if (
      !current ||
      current.disabled ||
      current.key !== prompt?.key ||
      inProgress.current
    )
      return;
    inProgress.current = true;
    setError(undefined);
    setPending(true);
    void Promise.resolve()
      .then(current.run)
      .then(() => setPrompt(undefined))
      .catch((e) => setError(hardwareError(e)))
      .finally(() => {
        inProgress.current = false;
        setPending(false);
      });
  }
  return { prompt, error, pending, open, close, submit };
}
