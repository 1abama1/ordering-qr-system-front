import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/store';
import { useRealtime } from '../realtime/context';
import { devicesOptions, hardwareApi, hardwareError, hardwareKey } from './api';
import {
  defaultPrefs,
  HardwareContext,
  type ControllerPrefs,
  type HardwareContextValue,
} from './context';
import {
  buttonsAvailable,
  InputFence,
  isTextEntry,
  type InputContext,
} from './input';
import { useHardwareStatusSync } from './realtime';
import {
  buttonEventSchema,
  parseFrame,
  type ButtonEvent,
  type Control,
} from './schemas';

type Selection = { device: string };
type BindingState = Pick<HardwareContextValue, 'control' | 'error' | 'last'> & {
  owner: Selection;
  transport: NonNullable<ReturnType<typeof useRealtime>['staffTransport']>;
};
type ActiveInput = Pick<HardwareContextValue, 'input'>['input'];

function readPrefs() {
  const result = { ...defaultPrefs };
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem('dastor:controller:prefs') ?? '{}',
    );
    if (saved && typeof saved === 'object')
      for (const key of Object.keys(result) as (keyof ControllerPrefs)[]) {
        const value = Reflect.get(saved, key);
        if (typeof value === 'boolean' && key !== 'testing')
          result[key] = value;
      }
  } catch {
    /* Storage can be unavailable in kiosk/private mode. */
  }
  return result;
}

export function HardwareProvider({ children }: { children: ReactNode }) {
  const session = useAuth((s) => s.session);
  const { staffTransport } = useRealtime();
  const qc = useQueryClient();
  const statusReady = useHardwareStatusSync();
  const [prefs, setPrefs] = useState(readPrefs);
  const [target, setTarget] = useState<Selection>();
  const [state, setState] = useState<BindingState>();
  const [input, setInput] = useState<ActiveInput>();
  const handler = useRef<InputContext>(undefined);
  const abandon = useRef<() => void>(undefined);
  // Poll observations while a controller is selected, including on kitchen and stop-list routes.
  useQuery({ ...devicesOptions, enabled: !!target });

  const register = useCallback((next: InputContext) => {
    handler.current = next;
    setInput((previous) =>
      previous?.label === next.label &&
      Object.entries(next.hints).every(
        ([key, value]) =>
          previous.hints[key as keyof typeof next.hints] === value,
      )
        ? previous
        : { label: next.label, hints: next.hints },
    );
    return () => {
      if (handler.current === next) handler.current = undefined;
    };
  }, []);
  const setPref = useCallback(
    (key: keyof ControllerPrefs, value: boolean) =>
      setPrefs((p) => ({ ...p, [key]: value })),
    [],
  );
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('hardware-dark', prefs.dark);
    root.classList.toggle('hardware-light', !prefs.dark);
    root.classList.toggle('hardware-contrast', prefs.contrast);
    root.classList.toggle('hardware-large-focus', prefs.largeFocus);
    try {
      localStorage.setItem(
        'dastor:controller:prefs',
        JSON.stringify({ ...prefs, testing: false }),
      );
    } catch {
      /* Preferences are optional. */
    }
    return () =>
      root.classList.remove(
        'hardware-dark',
        'hardware-light',
        'hardware-contrast',
        'hardware-large-focus',
      );
  }, [prefs]);
  const testing = useRef(false);
  useEffect(() => {
    testing.current = prefs.testing;
  }, [prefs.testing]);
  const bind = useCallback((device: string) => {
    abandon.current?.();
    setTarget({ device });
  }, []);
  const release = useCallback(() => {
    abandon.current?.();
    setTarget(undefined);
  }, []);

  useEffect(() => {
    if (
      !target ||
      !session ||
      !staffTransport ||
      !statusReady ||
      !staffTransport.available()
    )
      return;
    const owner = target;
    const transport = staffTransport;
    const { accessToken, staff } = session;
    let stopped = false,
      receiptAt = 0;
    let control: Control | undefined;
    let closeTopic: (() => void) | undefined;
    let renew: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let repeat: ReturnType<typeof setTimeout> | undefined;
    let held: ButtonEvent | undefined;
    const controller = new AbortController();
    const fence = new InputFence();
    function clearRepeat() {
      held = undefined;
      clearTimeout(repeat);
    }
    function sendRelease(current: Control) {
      void hardwareApi
        .release(current.controlSessionId, accessToken)
        .catch(() => {});
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      receiptAt = 0;
      controller.abort();
      clearTimeout(expiry);
      clearTimeout(renew);
      clearRepeat();
      closeTopic?.();
      if (control) sendRelease(control);
    }
    abandon.current = stop;
    function fail(error: string) {
      if (stopped) return;
      stop();
      setState({ owner, transport, error });
    }
    function validControl(candidate: Control) {
      return (
        candidate.deviceId === owner.device &&
        candidate.staffUserId === staff.id &&
        candidate.browserClientInstanceId === transport.browserId &&
        (!control || candidate.controlSessionId === control.controlSessionId) &&
        Date.parse(candidate.expiresAt) > Date.now()
      );
    }
    function currentContext(event: ButtonEvent) {
      const device = qc
        .getQueryData(devicesOptions.queryKey)
        ?.find((d) => d.deviceId === owner.device);
      const context = handler.current;
      if (
        !receiptAt ||
        stopped ||
        !transport.available() ||
        !control ||
        useAuth.getState().session?.accessToken !== accessToken ||
        Date.now() >= Date.parse(control.expiresAt) ||
        Date.now() >= Date.parse(event.payload.expiresAt) ||
        document.visibilityState === 'hidden' ||
        !buttonsAvailable(device) ||
        device?.serialEpoch !== event.payload.serialEpoch ||
        testing.current ||
        !context ||
        isTextEntry(document.activeElement)
      )
        return undefined;
      const activeDialog = document.querySelector(
        '[role="dialog"][data-state="open"]',
      );
      return !!activeDialog === !!context.modal ? context : undefined;
    }
    function receive(body: string) {
      if (
        !control ||
        !receiptAt ||
        stopped ||
        !transport.available() ||
        useAuth.getState().session?.accessToken !== accessToken
      )
        return;
      const event = parseFrame(buttonEventSchema, body);
      const snapshot = qc.getQueryState(devicesOptions.queryKey);
      const device = snapshot?.data?.find((d) => d.deviceId === owner.device);
      if (
        !event ||
        snapshot?.status !== 'success' ||
        !buttonsAvailable(device) ||
        !device?.serialEpoch ||
        !fence.accepts(
          event,
          control,
          device.serialEpoch,
          receiptAt,
          Date.now(),
        )
      )
        return;
      setState({ owner, transport, control, last: event });
      if (event.payload.edge === 'RELEASE') {
        if (held?.payload.button === event.payload.button) clearRepeat();
        return;
      }
      clearRepeat();
      const context = currentContext(event);
      const key = context?.key;
      context?.handle(event.payload.button);
      if (!context?.repeat || !['UP', 'DOWN'].includes(event.payload.button))
        return;
      held = event;
      const tick = () => {
        if (held !== event) return;
        const live = currentContext(event);
        if (!live || live.key !== key || !live.repeat) {
          clearRepeat();
          return;
        }
        live.handle(event.payload.button);
        repeat = setTimeout(tick, 220);
      };
      repeat = setTimeout(tick, 450);
    }
    function schedule() {
      clearTimeout(expiry);
      expiry = setTimeout(
        () => fail('Сессия пульта истекла. Подключите пульт снова.'),
        Math.max(0, Date.parse(control!.expiresAt) - Date.now()),
      );
      renew = setTimeout(() => {
        if (
          stopped ||
          !transport.available() ||
          !control ||
          !validControl(control)
        )
          return;
        void hardwareApi
          .renew(control.controlSessionId, controller.signal)
          .then((next) => {
            if (stopped) return;
            if (!validControl(next)) {
              fail('Сервер вернул недействительную сессию пульта.');
              return;
            }
            control = next;
            setState((previous) => ({
              owner,
              transport,
              control: next,
              last: previous?.owner === owner ? previous.last : undefined,
            }));
            schedule();
          })
          .catch((error) => fail(hardwareError(error)));
      }, 10000);
    }
    const pageHide = () => {
      stop();
      setTarget(undefined);
    };
    window.addEventListener('pagehide', pageHide);
    window.addEventListener('blur', clearRepeat);
    void hardwareApi
      .bind(owner.device, transport.browserId)
      .then((next) => {
        if (stopped) {
          sendRelease(next);
          return;
        }
        control = next;
        if (!transport.available() || !validControl(next)) {
          fail('Сервер вернул недействительную сессию пульта.');
          return;
        }
        closeTopic = transport.subscribe(
          '/topic/hardware/control/' + next.controlSessionId,
          receive,
          () => {
            void Promise.all([
              qc.fetchQuery({ ...devicesOptions, staleTime: 0 }),
              qc.invalidateQueries({
                queryKey: hardwareKey,
                predicate: (query) => query.queryKey[2] !== 'devices',
              }),
            ])
              .then(() => {
                if (stopped || !transport.available()) return;
                if (!validControl(next)) {
                  fail('Сессия пульта истекла. Подключите пульт снова.');
                  return;
                }
                receiptAt = Date.now();
                setState({ owner, transport, control: next });
                schedule();
              })
              .catch((error) => fail(hardwareError(error)));
          },
          () =>
            fail(
              'Нет подтверждения подписки. Проверьте соединение и подключите пульт снова.',
            ),
        );
      })
      .catch((error) => fail(hardwareError(error)));
    return () => {
      stop();
      if (abandon.current === stop) abandon.current = undefined;
      window.removeEventListener('pagehide', pageHide);
      window.removeEventListener('blur', clearRepeat);
    };
  }, [target, session, staffTransport, statusReady, qc]);

  const binding =
    target &&
    state?.owner === target &&
    state.transport === staffTransport &&
    statusReady
      ? state
      : undefined;
  const phase = !target
    ? 'idle'
    : !statusReady
      ? 'waiting'
      : binding?.error
        ? 'error'
        : binding?.control
          ? 'bound'
          : 'binding';
  return (
    <HardwareContext.Provider
      value={{
        phase,
        control: binding?.control,
        error: binding?.error,
        last: binding?.last,
        target: target?.device,
        prefs,
        setPref,
        bind,
        release,
        input,
        register,
      }}
    >
      {children}
    </HardwareContext.Provider>
  );
}
