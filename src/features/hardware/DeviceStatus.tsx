import { Activity, Cable, Cpu, RadioTower, ShieldAlert } from 'lucide-react';
import { useRealtime } from '../realtime/context';
import { buttonsAvailable } from './input';
import { clockLabel, deviceBlock, motionLabels } from './presentation';
import type { Device } from './schemas';

export function DeviceStatus({
  device,
  fresh,
}: {
  device?: Device;
  fresh: boolean;
}) {
  const { state } = useRealtime();
  const reason = deviceBlock(device, fresh);
  const online = fresh && device?.connectionStatus === 'ONLINE';
  const usbOnly =
    buttonsAvailable(device) && !device?.capabilities.includes('CONVEYOR');
  return (
    <section className="hw-panel" aria-label="Состояние оборудования">
      <h2>
        <Activity size={21} />
        Состояние оборудования
      </h2>
      <dl className="hw-signals">
        <div>
          <dt>
            <RadioTower size={16} />
            Backend
          </dt>
          <dd>{fresh ? 'Доступен' : 'Нет свежего ответа'}</dd>
        </div>
        <div>
          <dt>
            <Activity size={16} />
            STOMP
          </dt>
          <dd>
            {state === 'live'
              ? 'Подключён'
              : state === 'connecting'
                ? 'Подключение'
                : 'Обновление через REST'}
          </dd>
        </div>
        <div>
          <dt>
            <Cpu size={16} />
            Gateway
          </dt>
          <dd>
            {online
              ? 'В сети'
              : device?.revoked
                ? 'Отозван'
                : device
                  ? 'Вне сети'
                  : 'Не выбран'}
          </dd>
        </div>
        <div>
          <dt>
            <Cable size={16} />
            Arduino
          </dt>
          <dd>
            {!online
              ? 'Нет свежих данных'
              : device.serialConnected && device.arduinoDetected
                ? 'Подключена'
                : 'Не найдена'}
          </dd>
        </div>
        <div>
          <dt>Прошивка</dt>
          <dd>
            {!online || !device.firmwareVersion
              ? 'Не подтверждена'
              : device.firmwareVersion +
                (device.firmwareCompatible
                  ? ' · совместима'
                  : usbOnly
                    ? ' · USB-only'
                    : ' · несовместима')}
          </dd>
        </div>
        <div>
          <dt>Конвейер</dt>
          <dd>
            {online ? motionLabels[device.conveyorState] : 'Нет свежих данных'}
          </dd>
        </div>
        <div>
          <dt>Кнопки</dt>
          <dd>
            {online && buttonsAvailable(device)
              ? 'Доступны'
              : 'Нет подтверждения'}
          </dd>
        </div>
        <div>
          <dt>Heartbeat</dt>
          <dd>{clockLabel(device?.lastSeenAt)}</dd>
        </div>
      </dl>
      {reason ? (
        <div
          className="hw-notice"
          role={
            device?.needsInspection || device?.faultCode ? 'alert' : 'status'
          }
        >
          <ShieldAlert size={19} />
          <span>
            {reason}
            {device?.faultCode && (
              <small>Код устройства {device.faultCode}</small>
            )}
          </span>
        </div>
      ) : (
        <p className="hw-ready" role="status">
          Готовность подтверждена сервером
        </p>
      )}
    </section>
  );
}

export function Stations({
  device,
  fresh,
  target,
  order,
}: {
  device?: Device;
  fresh: boolean;
  target?: number | null;
  order?: number | null;
}) {
  const visible =
    fresh &&
    device?.connectionStatus === 'ONLINE' &&
    device.serialConnected &&
    device.arduinoDetected &&
    device.firmwareCompatible;
  const current = visible ? device.currentPosition : null;
  const estimate = visible ? device.estimatedPosition : null;
  const home = visible && device.homeConfirmed;
  return (
    <section
      className="hw-panel hw-station-panel"
      aria-label="Схема шести станций"
    >
      <div className="hw-panel-heading">
        <h2>Станции доставки</h2>
        <span className="hw-pill" data-known={!!current || !!home}>
          {home
            ? 'HOME подтверждён'
            : estimate
              ? 'Расчётная станция ' + estimate
              : current
                ? 'Текущая позиция ' + current
                : 'Позиция неизвестна'}
        </span>
      </div>
      <ol className="hw-stations">
        {[1, 2, 3, 4, 5, 6].map((station) => {
          const table = device?.mappings.find(
            (m) => m.station === station,
          )?.tableNumber;
          return (
            <li
              key={station}
              data-current={station === current}
              data-target={station === target}
            >
              <span>Станция {station}</span>
              <b>{table ? 'Столик ' + table : 'Не назначен'}</b>
              {station === estimate && <small>Расчётная позиция</small>}
              {station === current && <small>Текущая позиция</small>}
              {station === target && (
                <small>Цель{order ? ' · заказ #' + order : ''}</small>
              )}
            </li>
          );
        })}
      </ol>
      <div className="hw-station-legend" aria-hidden="true">
        <span>
          {device?.capabilities.includes('TIMED_CONVEYOR')
            ? 'По таймеру'
            : 'Текущая позиция'}
        </span>
        <span>Цель</span>
      </div>
    </section>
  );
}
