import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cpu, Link2, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  devicesOptions,
  hardwareApi,
  hardwareError,
  hardwareKey,
} from '../../features/hardware/api';
import { useHardwareStatusSync } from '../../features/hardware/realtime';
import { DeviceStatus, Stations } from '../../features/hardware/DeviceStatus';
import { ConfirmAction } from '../../features/hardware/ConfirmAction';
import { useConfirmAction } from '../../features/hardware/confirm';
import { clockLabel } from '../../features/hardware/presentation';
import type { Device, Pairing } from '../../features/hardware/schemas';
import { Button } from '../../shared/components/ui/button';
import { Dialog } from '../../shared/components/ui/dialog';
import '../../features/hardware/hardware.css';

const auditNames: Record<string, string> = {
  ENROLLED: 'Gateway зарегистрирован',
  DEVICE_REVOKED: 'Устройство отозвано',
  PAIRING_CREATED: 'Создан код регистрации',
  CONTROL_BOUND: 'Пульт привязан',
  CONTROL_RELEASED: 'Пульт освобождён',
  COMMAND_CREATED: 'Команда создана',
  COMMAND_DISPATCHED: 'Команда передана',
  COMMAND_LEASED: 'Команда выдана',
  NEEDS_INSPECTION: 'Требуется проверка',
  DELIVERY_PICKED_UP: 'Получение подтверждено',
  DELIVERY_ARRIVED: 'Оператор подтвердил прибытие',
  MAPPING_UPDATED: 'Станции назначены',
  INSPECTION_CONFIRMED: 'Проверка подтверждена',
};

function PairGateway({
  close,
  onEnrolled,
}: {
  close(): void;
  onEnrolled(deviceId: string): void;
}) {
  const [name, setName] = useState('');
  const [pairing, setPairing] = useState<Pairing>();
  const [error, setError] = useState<string>();
  const [waiting, setWaiting] = useState(false);
  const [now, setNow] = useState(Date.now);
  const guard = useRef(false);
  const seconds = pairing
    ? Math.max(0, Math.ceil((Date.parse(pairing.expiresAt) - now) / 1000))
    : 0;
  useEffect(() => {
    if (!pairing) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pairing]);
  const progress = useQuery({
    queryKey: [...hardwareKey, 'pairing', pairing?.pairingId],
    queryFn: ({ signal }) =>
      hardwareApi.pairingProgress(pairing!.pairingId, signal),
    enabled: !!pairing && seconds > 0,
    refetchInterval: (query) => (query.state.data?.completed ? false : 2000),
    gcTime: 0,
  });
  useEffect(() => {
    if (progress.data?.completed && progress.data.deviceId)
      onEnrolled(progress.data.deviceId);
  }, [progress.data, onEnrolled]);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (guard.current || !name.trim()) return;
    guard.current = true;
    setError(undefined);
    setWaiting(true);
    void hardwareApi
      .pairing(name.trim())
      .then((next) => {
        setNow(Date.now());
        setPairing(next);
      })
      .catch((e) => setError(hardwareError(e)))
      .finally(() => {
        guard.current = false;
        setWaiting(false);
      });
  }
  return (
    <Dialog
      open
      title="Добавить Gateway"
      onOpenChange={(open) => {
        if (!open && !waiting) close();
      }}
      description="Введите одноразовый код в разделе подключения настольного приложения на компьютере кухни."
    >
      {progress.data?.completed ? (
        <div className="hw-ready" role="status">
          Gateway зарегистрирован. Дождитесь первого heartbeat.
        </div>
      ) : pairing && seconds > 0 ? (
        <div className="hw-pairing">
          <code aria-label="Одноразовый код">{pairing.pairingCode}</code>
          <p>
            Действует ещё {seconds} с · до {clockLabel(pairing.expiresAt)}
          </p>
          <p className="hw-meta">Ожидаем регистрацию Gateway…</p>
          {progress.isError && (
            <p className="hw-notice" role="alert">
              {hardwareError(progress.error)}
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="hw-settings">
          {pairing && (
            <p className="hw-notice" role="status">
              Код истёк. Создайте новый.
            </p>
          )}
          <label className="hw-field">
            Название Gateway
            <input
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <Button disabled={waiting || !name.trim()} type="submit">
            {waiting ? 'Запрашиваем код…' : 'Получить код'}
          </Button>
        </form>
      )}
      {error && (
        <p className="hw-notice" role="alert">
          {error}
        </p>
      )}
      {progress.data?.completed && (
        <Button variant="secondary" onClick={close}>
          Готово
        </Button>
      )}
    </Dialog>
  );
}

function StationEditor({ device, close }: { device: Device; close(): void }) {
  const [numbers, setNumbers] = useState(() =>
    Array.from({ length: 6 }, (_, i) =>
      String(
        device.mappings.find((m) => m.station === i + 1)?.tableNumber ?? '',
      ),
    ),
  );
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const guard = useRef(false);
  const qc = useQueryClient();
  const blocked = !device.paused || device.activeCommandId !== null;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (guard.current || blocked) return;
    const tables = numbers.map(Number);
    if (
      new Set(tables).size !== 6 ||
      tables.some((n) => !Number.isInteger(n) || n < 1 || n > 10000)
    ) {
      setError('Введите шесть разных номеров столиков от 1 до 10000.');
      return;
    }
    guard.current = true;
    setError(undefined);
    setPending(true);
    void hardwareApi
      .mappings(
        device.deviceId,
        tables.map((tableNumber, i) => ({ tableNumber, station: i + 1 })),
      )
      .then(async () => {
        await qc.invalidateQueries({ queryKey: hardwareKey });
        close();
      })
      .catch((e) => setError(hardwareError(e)))
      .finally(() => {
        guard.current = false;
        setPending(false);
      });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
      title="Назначить станции"
      description="Свяжите каждую физическую станцию с существующим столиком. Перед изменением приостановите Gateway."
    >
      <form onSubmit={submit} className="hw-settings">
        <div className="hw-map-form">
          {numbers.map((n, i) => (
            <label className="hw-field" key={i}>
              Станция {i + 1}
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={n}
                disabled={pending || blocked}
                onChange={(e) =>
                  setNumbers((previous) =>
                    previous.map((v, index) =>
                      index === i ? e.target.value : v,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
        {error && (
          <p className="hw-notice" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending || blocked}>
          Сохранить назначение
        </Button>
      </form>
    </Dialog>
  );
}

export default function HardwarePage() {
  useHardwareStatusSync();
  const qc = useQueryClient();
  const devices = useQuery(devicesOptions);
  const [chosen, setChosen] = useState('');
  const device =
    devices.data?.find((d) => d.deviceId === chosen) ?? devices.data?.[0];
  const [pair, setPair] = useState(false);
  const [edit, setEdit] = useState(false);
  const confirm = useConfirmAction();
  const diagnostics = useQuery({
    queryKey: [...hardwareKey, 'diagnostics', device?.deviceId],
    queryFn: ({ signal }) => hardwareApi.diagnostics(device!.deviceId, signal),
    enabled: !!device,
    refetchInterval: 7500,
  });
  const id = device?.deviceId;
  function showAction(kind: 'inspect' | 'revoke') {
    if (!id) return;
    const inspect = kind === 'inspect';
    confirm.open({
      key: kind + '/' + id,
      title: inspect ? 'Подтвердить проверку' : 'Отозвать Gateway',
      description: inspect
        ? device?.capabilities.includes('TIMED_CONVEYOR')
          ? 'Поставьте Gateway на паузу. Проверьте механизм, подтвердите HOME и осмотр в локальном приложении.'
          : 'Проверьте физическое положение и отсутствие движения. Оставьте Gateway на паузе.'
        : 'Доступ устройства и привязка пульта будут прекращены. Проверьте физическое состояние оборудования.',
      confirmLabel: inspect ? 'Оборудование проверено' : 'Отозвать доступ',
      run: async () => {
        await (inspect ? hardwareApi.inspection(id) : hardwareApi.revoke(id));
        await qc.invalidateQueries({ queryKey: hardwareKey });
      },
    });
  }
  const current =
    confirm.prompt?.key.endsWith('/' + id) && devices.isSuccess
      ? confirm.prompt
      : undefined;
  return (
    <div className="hw-workspace">
      <header className="hw-heading">
        <div>
          <h1>Оборудование</h1>
          <p>Регистрация Gateway, станции доставки и диагностика.</p>
        </div>
        <div className="hw-actions">
          <Button
            variant="secondary"
            size="icon"
            aria-label="Обновить устройства"
            onClick={() => void devices.refetch()}
          >
            <RefreshCw size={18} />
          </Button>
          <Button onClick={() => setPair(true)}>
            <Plus size={19} />
            Добавить Gateway
          </Button>
        </div>
      </header>
      {devices.isError && (
        <p className="hw-notice" role="alert">
          {hardwareError(devices.error)}
        </p>
      )}
      {devices.isPending && <p role="status">Загружаем устройства…</p>}
      {devices.isSuccess && !device && (
        <div className="hw-panel hw-empty">
          Зарегистрированных Gateway пока нет.
        </div>
      )}
      {device && (
        <>
          <div className="hw-panel">
            <div className="hw-panel-heading">
              <h2>
                <Cpu size={21} />
                Gateway
              </h2>
              <label className="hw-field">
                <span className="sr-only">Выбранный Gateway</span>
                <select
                  value={id}
                  onChange={(e) => {
                    setChosen(e.target.value);
                    setEdit(false);
                  }}
                >
                  {devices.data?.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.name}
                      {d.revoked ? ' · отозван' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="hw-actions">
              <Button
                variant="secondary"
                disabled={
                  !devices.isSuccess ||
                  device.revoked ||
                  !device.paused ||
                  !!device.activeCommandId
                }
                onClick={() => setEdit(true)}
              >
                Назначить станции
              </Button>
              <Button
                variant="secondary"
                disabled={
                  !devices.isSuccess ||
                  !device.needsInspection ||
                  !device.paused ||
                  device.revoked
                }
                onClick={() => showAction('inspect')}
              >
                Подтвердить проверку
              </Button>
              <Button
                variant="danger"
                disabled={!devices.isSuccess || device.revoked}
                onClick={() => showAction('revoke')}
              >
                <ShieldAlert size={17} />
                Отозвать
              </Button>
            </div>
          </div>
          <div className="hw-top">
            <DeviceStatus device={device} fresh={devices.isSuccess} />
            <Stations device={device} fresh={devices.isSuccess} />
            <section className="hw-panel">
              <h2>
                <Link2 size={21} />
                Диагностика
              </h2>
              {diagnostics.isError && (
                <p role="alert" className="hw-notice">
                  {hardwareError(diagnostics.error)}
                </p>
              )}
              {diagnostics.isSuccess && (
                <p>
                  {diagnostics.data.controllerStaff
                    ? 'Пульт · ' +
                      diagnostics.data.controllerStaff +
                      ' до ' +
                      clockLabel(diagnostics.data.controllerExpiresAt)
                    : 'Нет активной привязки пульта'}
                </p>
              )}
              <p>Возможности {device.capabilities.join(', ') || '—'}</p>
              <p>
                Кнопки · принято {device.buttonAccepted}, отброшено{' '}
                {device.buttonDropped}
              </p>
              <p>
                Протокол {device.protocolVersion ?? '—'} · поколение связи{' '}
                {device.connectionGeneration}
              </p>
            </section>
          </div>
          <section className="hw-panel">
            <h2>Журнал устройства</h2>
            <div className="hw-rows">
              {diagnostics.data?.audit.map((event) => (
                <article className="hw-row" key={event.id}>
                  <div>
                    <h3>{auditNames[event.action] ?? event.action}</h3>
                    <p className="hw-meta">
                      {event.actorType} · {event.actorId} · {event.detail}
                    </p>
                  </div>
                  <time className="hw-meta" dateTime={event.occurredAt}>
                    {clockLabel(event.occurredAt)}
                  </time>
                </article>
              ))}
            </div>
            {diagnostics.isSuccess && !diagnostics.data.audit.length && (
              <p className="hw-empty">В журнале пока нет записей.</p>
            )}
          </section>
        </>
      )}
      {pair && (
        <PairGateway close={() => setPair(false)} onEnrolled={selectDevice} />
      )}
      {device && edit && (
        <StationEditor
          key={device.deviceId}
          device={device}
          close={() => setEdit(false)}
        />
      )}
      <ConfirmAction action={confirm} current={current} />
    </div>
  );

  function selectDevice(deviceId: string) {
    if (chosen === deviceId) return;
    setChosen(deviceId);
    void qc.invalidateQueries({ queryKey: devicesOptions.queryKey });
  }
}
