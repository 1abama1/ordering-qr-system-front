import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Gamepad2,
  X,
} from 'lucide-react';
import { Button } from '../../shared/components/ui/button';
import { useHardware } from './context';
import { buttonsAvailable } from './input';
import type { Device } from './schemas';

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
export function ControllerPanel({
  device,
  boundDeviceName,
  username,
}: {
  device?: Device;
  boundDeviceName?: string;
  username: string;
}) {
  const hardware = useHardware();
  const current =
    hardware.control?.deviceId === device?.deviceId && !!hardware.control;
  const available = buttonsAvailable(device);
  const last = hardware.last?.payload;
  return (
    <section className="hw-panel" aria-label="Физический пульт">
      <h2>
        <Gamepad2 size={21} />
        Физический пульт
      </h2>
      <p role="status">
        {phaseLabel[hardware.phase]}
        {hardware.control && boundDeviceName ? ' · ' + boundDeviceName : ''}
      </p>
      <p className="hw-meta">
        Сотрудник {username} ·{' '}
        {available ? 'Кнопки доступны' : 'Нет подтверждения связи с кнопками'}
      </p>
      {hardware.control && (
        <p className="hw-meta">
          Привязка до{' '}
          {new Date(hardware.control.expiresAt).toLocaleTimeString('ru')}
        </p>
      )}
      {hardware.error && (
        <div className="hw-notice" role="alert">
          {hardware.error}
        </div>
      )}
      <div className="hw-actions">
        <Button
          disabled={
            !device ||
            !available ||
            current ||
            ['waiting', 'binding'].includes(hardware.phase)
          }
          onClick={() => {
            if (device) hardware.bind(device.deviceId);
          }}
        >
          Подключить пульт
        </Button>
        {hardware.target && (
          <Button variant="secondary" onClick={hardware.release}>
            {hardware.control ? 'Отключить пульт' : 'Отменить подключение'}
          </Button>
        )}
      </div>
      <p className="hw-meta" aria-live="polite">
        Последняя кнопка{' '}
        {last
          ? last.button +
            ' · ' +
            (last.edge === 'PRESS' ? 'нажата' : 'отпущена')
          : '—'}
      </p>
      {hardware.prefs.testing && (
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
      )}
    </section>
  );
}
