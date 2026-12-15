import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Gamepad2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Button } from '../../shared/components/ui/button';
import { devicesOptions, hardwareError } from './api';
import { useHardware } from './context';
import { buttonUnavailableReason, type DropReason } from './input';

const keys = [
  ['UP', ArrowUp],
  ['DOWN', ArrowDown],
  ['LEFT', ArrowLeft],
  ['RIGHT', ArrowRight],
  ['YES', Check],
  ['NO', X],
] as const;
export function ControllerHints() {
  const { prefs, input, phase, last } = useHardware();
  if (!prefs.hints || phase !== 'bound' || !input) return null;
  return (
    <aside className="hw-hints" aria-label="Подсказки пульта">
      <strong>
        <Gamepad2 size={18} />
        {prefs.testing ? 'Проверка пульта' : input.label}
      </strong>
      {keys.map(([key, Icon]) => (
        <span
          key={key}
          data-pressed={
            last?.payload.button === key && last.payload.edge === 'PRESS'
          }
        >
          <kbd>
            <Icon size={14} />
            {key}
          </kbd>
          <small>{input.hints[key]}</small>
        </span>
      ))}
    </aside>
  );
}
const phaseLabel = {
  idle: 'Пульт не привязан',
  waiting: 'Ожидаем соединение STOMP',
  binding: 'Подтверждаем подписку',
  bound: 'Пульт привязан',
  error: 'Привязка недоступна',
};

const dropLabels: Record<DropReason, string> = {
  BTN_SCHEMA_REJECTED: 'Некорректный формат события',
  BTN_NO_CONTROL_SESSION: 'Нет активной сессии',
  BTN_SUBSCRIPTION_NOT_READY: 'Подписка ещё не подтверждена',
  BTN_AUTH_CHANGED: 'Изменилась сессия сотрудника',
  BTN_DEVICE_NOT_AVAILABLE: 'Нет актуального состояния пульта',
  BTN_WRONG_BINDING: 'Событие для другой привязки',
  BTN_EPOCH_MISMATCH: 'Другая Serial-сессия',
  BTN_SESSION_EXPIRED: 'Истекла сессия пульта',
  BTN_EXPIRED: 'Истёк срок события',
  BTN_BEFORE_SESSION: 'Событие создано до сессии',
  BTN_TIMESTAMP_OUT_OF_RANGE: 'Время события вне допустимого окна',
  BTN_DUPLICATE: 'Дубликат или старая последовательность',
  BTN_HIDDEN: 'Вкладка скрыта',
  BTN_TEST_MODE: 'Включён режим проверки',
  BTN_TEXT_INPUT_FOCUSED: 'Фокус в поле ввода',
  BTN_MODAL_MISMATCH: 'Открыт другой диалог',
  BTN_NO_HANDLER: 'Нет обработчика для текущей страницы',
};

const yesNo = (value: boolean | undefined) =>
  value === undefined ? '—' : value ? 'Да' : 'Нет';

export function ControllerPanel({
  staffId,
  focusKitchen,
}: {
  staffId: number;
  focusKitchen(): void;
}) {
  const hardware = useHardware();
  const devices = useQuery({
    ...devicesOptions,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const { pathname } = useLocation();
  const storageKey = 'dastor:controller:gateway:' + staffId;
  const [preferred, setPreferred] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey) ?? '';
    } catch {
      return '';
    }
  });
  const [selection, setSelection] = useState<string>();
  const items = devices.data ?? [];
  const deviceId =
    selection ??
    hardware.target ??
    items.find((device) => device.deviceId === preferred)?.deviceId ??
    (items.find((device) => !buttonUnavailableReason(device)) ?? items[0])
      ?.deviceId ??
    '';
  const device = items.find((device) => device.deviceId === deviceId);
  const bound = items.find(
    (device) => device.deviceId === hardware.control?.deviceId,
  );
  const observed = bound ?? device;
  const unavailable = devices.isError
    ? hardwareError(devices.error)
    : devices.isPending
      ? 'Загружаем список Gateway…'
      : buttonUnavailableReason(device);
  const current = hardware.control?.deviceId === deviceId;
  const last = hardware.last?.payload;
  const diagnostics = hardware.diagnostics;
  const reconnect =
    hardware.phase === 'error' || (deviceId === preferred && !hardware.target);
  const waiting = hardware.phase === 'waiting' || hardware.phase === 'binding';
  function connect() {
    if (!device || unavailable) return;
    setPreferred(device.deviceId);
    try {
      sessionStorage.setItem(storageKey, device.deviceId);
    } catch {
      /* A preferred Gateway is optional. */
    }
    focusKitchen();
    hardware.bind(device.deviceId);
  }
  function toggleTestMode() {
    hardware.setPref('testing', !hardware.prefs.testing);
    if (hardware.prefs.testing) focusKitchen();
  }

  return (
    <section className="hw-controller" aria-label="Физический пульт">
      <div className="hw-controller-bar">
        <div>
          <h2>
            <Gamepad2 size={18} /> Физический пульт
          </h2>
          <p role="status">
            {phaseLabel[hardware.phase]}
            {bound ? ' · ' + bound.name : ''}
          </p>
        </div>
        <label className="hw-field">
          <span>Gateway пульта</span>
          <select
            value={deviceId}
            onChange={(event) => setSelection(event.target.value)}
          >
            <option value="" disabled>
              Выберите Gateway
            </option>
            {items.map((item) => (
              <option key={item.deviceId} value={item.deviceId}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="hw-actions">
          <Button
            disabled={!!unavailable || current || waiting}
            onClick={connect}
          >
            {reconnect ? 'Подключить пульт снова' : 'Подключить пульт'}
          </Button>
          {hardware.target && (
            <Button
              variant="secondary"
              onClick={() => {
                focusKitchen();
                hardware.release();
              }}
            >
              {hardware.control ? 'Отключить пульт' : 'Отменить подключение'}
            </Button>
          )}
        </div>
      </div>
      {unavailable && <p className="hw-meta">{unavailable}</p>}
      {hardware.phase === 'bound' && !last && (
        <p className="hw-meta">
          Подписка подтверждена. Ожидаем первое нажатие от Gateway.
        </p>
      )}
      {hardware.error && (
        <div className="hw-notice" role="alert">
          {hardware.error}
        </div>
      )}
      <p className="hw-meta" aria-live="polite">
        Последняя кнопка{' '}
        {last
          ? last.button +
            ' · ' +
            (last.edge === 'PRESS' ? 'нажата' : 'отпущена')
          : '—'}
      </p>
      {hardware.prefs.testing && (
        <div className="hw-controller-test">
          <p role="status">
            Режим проверки включён. Кнопки временно не управляют кухней.
          </p>
          <Button variant="secondary" onClick={toggleTestMode}>
            Выйти из режима проверки
          </Button>
          <div className="hw-keypad" aria-label="Проверка шести кнопок">
            {keys.map(([key, Icon]) => (
              <kbd
                key={key}
                data-pressed={last?.button === key && last.edge === 'PRESS'}
              >
                <Icon size={17} />
                {key}
              </kbd>
            ))}
          </div>
        </div>
      )}
      <details className="hw-controller-diagnostics">
        <summary>Диагностика пульта</summary>
        <dl>
          <div>
            <dt>Gateway</dt>
            <dd>{observed?.connectionStatus ?? '—'}</dd>
          </div>
          <div>
            <dt>Arduino обнаружена</dt>
            <dd>{yesNo(observed?.arduinoDetected)}</dd>
          </div>
          <div>
            <dt>Serial подключён</dt>
            <dd>{yesNo(observed?.serialConnected)}</dd>
          </div>
          <div>
            <dt>Прошивка</dt>
            <dd>{observed?.firmwareVersion ?? '—'}</dd>
          </div>
          <div>
            <dt>Контроллер кнопок онлайн</dt>
            <dd>{yesNo(observed?.buttonControllerOnline)}</dd>
          </div>
          <div>
            <dt>STOMP подключён</dt>
            <dd>{yesNo(hardware.stompConnected)}</dd>
          </div>
          <div>
            <dt>Подписка подтверждена</dt>
            <dd>{yesNo(!!hardware.control)}</dd>
          </div>
          <div>
            <dt>Сессия пульта</dt>
            <dd>
              {hardware.control
                ? 'Активна до ' +
                  new Date(hardware.control.expiresAt).toLocaleTimeString('ru')
                : 'Не активна'}
            </dd>
          </div>
          <div>
            <dt>Последнее событие</dt>
            <dd>
              {last ? `${last.button} · ${last.edge} · seq ${last.seq}` : '—'}
            </dd>
          </div>
          <div>
            <dt>Время получения</dt>
            <dd>
              {diagnostics.receivedAt
                ? new Date(diagnostics.receivedAt).toLocaleTimeString('ru')
                : '—'}
            </dd>
          </div>
          <div>
            <dt>Backend принял / отбросил</dt>
            <dd>
              {observed
                ? `${observed.buttonAccepted} / ${observed.buttonDropped}`
                : '—'}
            </dd>
          </div>
          <div>
            <dt>Последнее отбрасывание в Backend</dt>
            <dd>{observed?.lastButtonDropReason ?? '—'}</dd>
          </div>
          <div>
            <dt>Браузер получил / передал / отбросил</dt>
            <dd>
              {diagnostics.received} / {diagnostics.handled} /{' '}
              {diagnostics.dropped}
            </dd>
          </div>
          <div>
            <dt>Последний результат</dt>
            <dd>{diagnostics.lastResult ?? '—'}</dd>
          </div>
          <div>
            <dt>Последняя причина отбрасывания</dt>
            <dd>
              {diagnostics.lastDrop
                ? `${dropLabels[diagnostics.lastDrop]} (${diagnostics.lastDrop})`
                : '—'}
            </dd>
          </div>
          <div>
            <dt>Маршрут</dt>
            <dd>{pathname}</dd>
          </div>
          <div>
            <dt>Контекст управления</dt>
            <dd>{hardware.input?.label ?? '—'}</dd>
          </div>
          <div>
            <dt>Выбранный заказ</dt>
            <dd>{hardware.input?.selectedOrder ?? '—'}</dd>
          </div>
          <div>
            <dt>Режим проверки</dt>
            <dd>{yesNo(hardware.prefs.testing)}</dd>
          </div>
        </dl>
        {!hardware.prefs.testing && (
          <Button variant="secondary" onClick={toggleTestMode}>
            Проверить кнопки
          </Button>
        )}
      </details>
    </section>
  );
}
