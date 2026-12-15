import {
  useCallback,
  useLayoutEffect,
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
  type DropReason,
  type InputDiagnostics,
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
const emptyDiagnostics: InputDiagnostics = {
  received: 0,
  handled: 0,
  dropped: 0,
};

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
  const [diagnostics, setDiagnostics] = useState<{
    owner: Selection;
    transport: BindingState['transport'];
    value: InputDiagnostics;
  }>();
  const [input, setInput] = useState<ActiveInput>();
  const handler = useRef<InputContext>(undefined);
  const abandon = useRef<() => void>(undefined);
  const cancelHold = useRef<() => void>(undefined);
  const testing = useRef(false);
  const releaseBarrier = useRef<Promise<void>>(Promise.resolve());
  useQuery(devicesOptions);

  const trace = useRef<
    | { id: string; seq: number; received: number; dispatched: number }
    | undefined
  >(undefined);
  useLayoutEffect(() => {
    const press = trace.current;
    if (press && press.id === state?.last?.eventId) {
      trace.current = undefined;
      console.debug('BTN', press.id, press.seq, {
        dispatchMs: press.dispatched - press.received,
        commitMs: performance.now() - press.received,
      });
    }
  }, [state]);
  const previousContext = useRef<InputContext | undefined>(undefined);
  const register = useCallback((next: InputContext) => {
    if (
      previousContext.current?.key !== next.key ||
      previousContext.current?.modal !== next.modal ||
      !next.repeat
    )
      cancelHold.current?.();
    previousContext.current = next;
    handler.current = next;
    const { key, label, hints, selectedOrder } = next;
    setInput({ key, label, hints, selectedOrder });
    return () => {
      if (handler.current === next) {
        handler.current = undefined;
        setInput(undefined);
      }
    };
  }, []);
  const setPref = useCallback((key: keyof ControllerPrefs, value: boolean) => {
    if (key === 'testing') {
      testing.current = value;
      cancelHold.current?.();
    }
    setPrefs((p) => ({ ...p, [key]: value }));
  }, []);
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
    let stopped = false;
    let subscriptionReady = false;
    let control: Control | undefined;
    let closeTopic: (() => void) | undefined;
    let renew: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let repeat: ReturnType<typeof setTimeout> | undefined;
    let held: ButtonEvent | undefined;
    let releasing: Promise<void> | undefined;
    const previousRelease = releaseBarrier.current;
    const controller = new AbortController();
    const fence = new InputFence();
    function clearRepeat() {
      held = undefined;
      clearTimeout(repeat);
    }
    cancelHold.current = clearRepeat;
    function sendRelease(current: Control) {
      return (releasing ??= hardwareApi
        .release(current.controlSessionId, accessToken)
        .catch(() => {}));
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      subscriptionReady = false;
      controller.abort();
      clearTimeout(expiry);
      clearTimeout(renew);
      clearRepeat();
      closeTopic?.();
      releaseBarrier.current = control ? sendRelease(control) : pendingBind;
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
    function record(
      now: number,
      result: NonNullable<InputDiagnostics['lastResult']>,
    ) {
      const handled = result === 'BTN_HANDLER_DISPATCHED';
      const dropped = !handled && result !== 'BTN_RELEASE';
      setDiagnostics((previous) => {
        const counts =
          previous?.owner === owner && previous.transport === transport
            ? previous.value
            : emptyDiagnostics;
        return {
          owner,
          transport,
          value: {
            received: counts.received + 1,
            handled: counts.handled + Number(handled),
            dropped: counts.dropped + Number(dropped),
            receivedAt: now,
            lastResult: result,
            lastDrop: dropped ? result : counts.lastDrop,
          },
        };
      });
    }
    function bindingBlock(): DropReason | undefined {
      if (!control || stopped) return 'BTN_NO_CONTROL_SESSION';
      if (!subscriptionReady || !transport.available())
        return 'BTN_SUBSCRIPTION_NOT_READY';
      if (useAuth.getState().session?.accessToken !== accessToken)
        return 'BTN_AUTH_CHANGED';
    }
    function liveDevice() {
      const snapshot = qc.getQueryState(devicesOptions.queryKey);
      return snapshot?.status === 'success'
        ? snapshot.data?.find((d) => d.deviceId === owner.device)
        : undefined;
    }
    function contextBlock(
      context: InputContext | undefined,
    ): DropReason | undefined {
      if (document.visibilityState === 'hidden') return 'BTN_HIDDEN';
      if (testing.current) return 'BTN_TEST_MODE';
      if (!context) return 'BTN_NO_HANDLER';
      if (isTextEntry(document.activeElement)) return 'BTN_TEXT_INPUT_FOCUSED';
      const activeDialogs = document.querySelectorAll(
        '[role="dialog"][data-state="open"]',
      );
      const dialog = activeDialogs[0];
      if (
        context.modal
          ? activeDialogs.length !== 1 ||
            dialog.getAttribute('data-controller-dialog') !== context.modal
          : activeDialogs.length !== 0
      )
        return 'BTN_MODAL_MISMATCH';
    }
    function receive(body: string) {
      const received = performance.now();
      const now = Date.now();
      const blocked = bindingBlock();
      if (blocked || !control)
        return record(now, blocked ?? 'BTN_NO_CONTROL_SESSION');
      const event = parseFrame(buttonEventSchema, body);
      if (!event) return record(now, 'BTN_SCHEMA_REJECTED');
      const device = liveDevice();
      if (!buttonsAvailable(device) || !device?.serialEpoch)
        return record(now, 'BTN_DEVICE_NOT_AVAILABLE');
      const rejected = fence.reject(event, control, device.serialEpoch, now);
      if (rejected) return record(now, rejected);
      setState({ owner, transport, control, last: event });
      if (event.payload.edge === 'RELEASE') {
        if (held?.payload.button === event.payload.button) clearRepeat();
        return record(now, 'BTN_RELEASE');
      }
      clearRepeat();
      const context = handler.current;
      const unavailable = contextBlock(context);
      if (unavailable || !context)
        return record(now, unavailable ?? 'BTN_NO_HANDLER');
      context.handle(event.payload.button);
      trace.current = {
        id: event.eventId,
        seq: event.payload.seq,
        received,
        dispatched: performance.now(),
      };
      record(now, 'BTN_HANDLER_DISPATCHED');
      if (!context.repeat || !['UP', 'DOWN'].includes(event.payload.button))
        return;
      held = event;
      const tick = () => {
        if (held !== event) return;
        const live = handler.current;
        const device = liveDevice();
        const now = Date.now();
        if (
          !live?.repeat ||
          live.key !== context.key ||
          contextBlock(live) ||
          bindingBlock() ||
          !control ||
          now >= Date.parse(control.expiresAt) ||
          now >= Date.parse(event.payload.expiresAt) ||
          !buttonsAvailable(device) ||
          device?.serialEpoch !== event.payload.serialEpoch
        ) {
          clearRepeat();
          return;
        }
        live.handle(event.payload.button);
        repeat = setTimeout(tick, 120);
      };
      repeat = setTimeout(tick, 300);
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
    document.addEventListener('visibilitychange', clearRepeat);
    const pendingBind = previousRelease
      .then(() =>
        stopped
          ? undefined
          : hardwareApi.bind(owner.device, transport.browserId),
      )
      .then((next) => {
        if (!next) return;
        if (stopped) {
          return sendRelease(next);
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
            if (stopped || !transport.available()) return;
            if (!validControl(next)) {
              fail('Сессия пульта истекла. Подключите пульт снова.');
              return;
            }
            subscriptionReady = true;
            setState({ owner, transport, control: next });
            schedule();
            void Promise.allSettled([
              qc.fetchQuery({ ...devicesOptions, staleTime: 0 }),
              qc.invalidateQueries({
                queryKey: hardwareKey,
                predicate: (query) => query.queryKey[2] !== 'devices',
              }),
            ]);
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
      if (cancelHold.current === clearRepeat) cancelHold.current = undefined;
      window.removeEventListener('pagehide', pageHide);
      window.removeEventListener('blur', clearRepeat);
      document.removeEventListener('visibilitychange', clearRepeat);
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
        stompConnected: !!staffTransport?.available(),
        diagnostics:
          diagnostics?.owner === target &&
          diagnostics?.transport === staffTransport
            ? (diagnostics?.value ?? emptyDiagnostics)
            : emptyDiagnostics,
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
