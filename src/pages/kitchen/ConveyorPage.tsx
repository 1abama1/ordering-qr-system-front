import { useCallback, useRef, useState } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Clock3, ListChecks, RefreshCw, Settings2, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../features/auth/store';
import {
  boardKey,
  commandsOptions,
  devicesOptions,
  hardwareApi,
  hardwareError,
  hardwareKey,
  type BoardView,
  type CommandRequest,
} from '../../features/hardware/api';
import { ConfirmAction } from '../../features/hardware/ConfirmAction';
import {
  useConfirmAction,
  type ActionPrompt,
} from '../../features/hardware/confirm';
import { ControllerPanel } from '../../features/hardware/ControllerPanel';
import {
  controllerPreferenceKeys,
  preferenceLabels,
  useControllerInput,
  useHardware,
} from '../../features/hardware/context';
import { DeviceStatus, Stations } from '../../features/hardware/DeviceStatus';
import { confirmHints, listHints } from '../../features/hardware/input';
import { intent, useSelection } from '../../features/hardware/navigation';
import {
  clockLabel,
  commandLabels,
  deliveryLabels,
  deviceBlock,
  movingStates,
} from '../../features/hardware/presentation';
import type { BoardRow, Command } from '../../features/hardware/schemas';
import { Button } from '../../shared/components/ui/button';
import { secureUuid } from '../../shared/lib/uuid';

const views = [
  ['READY', 'Готовы к отправке'],
  ['ACTIVE', 'В пути'],
  ['ARRIVED', 'Прибыли'],
  ['HISTORY', 'История'],
  ['STATUS', 'Конвейер'],
  ['SETTINGS', 'Настройки пульта'],
] as const;
type View = (typeof views)[number][0];
const pageSize = 30;
type SelectedAction =
  | { type: 'move'; order: BoardRow; deviceId: string; station?: number }
  | { type: 'arrival'; order: BoardRow }
  | { type: 'pickup'; order: BoardRow }
  | { type: 'cancel'; command: Command }
  | { type: 'REQUEST_STATUS' | 'REQUEST_STOP'; deviceId: string };
const commandTitles = {
  MOVE_TO_TABLE: 'Доставка',
  REQUEST_STATUS: 'Запрос состояния',
  REQUEST_STOP: 'Программный стоп',
};

export default function ConveyorPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hardware = useHardware();
  const username = useAuth((s) => s.session?.staff.username ?? '');
  const devices = useQuery(devicesOptions);
  const [chosen, setChosen] = useState('');
  const device =
    devices.data?.find((d) => d.deviceId === (chosen || hardware.target)) ??
    devices.data?.find((d) => !d.revoked) ??
    devices.data?.[0];
  const deviceId = device?.deviceId ?? '';
  const commands = useQuery(commandsOptions(deviceId));
  const [view, setView] = useState<View>('READY');
  const boardView: BoardView =
    view === 'STATUS' || view === 'SETTINGS' ? 'READY' : view;
  const boardShown = view === boardView;
  const board = useInfiniteQuery({
    queryKey: [...boardKey, boardView],
    queryFn: ({ signal, pageParam }) =>
      hardwareApi.board(boardView, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) =>
      page.length === pageSize ? page.at(-1)?.orderId : undefined,
    enabled: boardShown,
    refetchInterval: 5000,
  });
  const rows = board.data?.pages.flat() ?? [];
  const [historyOrder, setHistoryOrder] = useState<number>();
  const attempts = useQuery({
    queryKey: [...hardwareKey, 'attempts', historyOrder],
    queryFn: ({ signal }) => hardwareApi.deliveries(historyOrder!, signal),
    enabled: historyOrder !== undefined,
  });
  const [selection, setSelection] = useState<SelectedAction>();
  const action = useConfirmAction();
  const [requests] = useState(() => new Map<string, CommandRequest>());
  const available = devices.isSuccess;
  const queueBusy = commands.data?.some(
    (c) => c.action === 'MOVE_TO_TABLE' && movingStates.has(c.status),
  );
  const motionBlock =
    deviceBlock(device, available) ??
    (!commands.isSuccess
      ? 'Состояние очереди ещё не подтверждено.'
      : queueBusy
        ? 'Доставка уже выполняется.'
        : undefined);
  const active = commands.data?.find(
    (c) => c.action === 'MOVE_TO_TABLE' && movingStates.has(c.status),
  );
  const promptKey = (
    kind: string,
    id: number | string,
    version?: string | number | null,
  ) => [kind, id, version].join('/');
  const refresh = useCallback(
    () => qc.invalidateQueries({ queryKey: hardwareKey }),
    [qc],
  );

  const create = useCallback(
    async (
      request:
        | Omit<
            Extract<CommandRequest, { action: 'MOVE_TO_TABLE' }>,
            'idempotencyKey'
          >
        | Omit<
            Extract<
              CommandRequest,
              { action: 'REQUEST_STOP' | 'REQUEST_STATUS' }
            >,
            'idempotencyKey'
          >,
      key: string,
    ) => {
      const body = requests.get(key) ?? {
        ...request,
        idempotencyKey: secureUuid(),
      };
      requests.set(key, body);
      if (requests.size > 100) {
        const oldest = requests.keys().next().value;
        if (oldest !== undefined) requests.delete(oldest);
      }
      try {
        const command = await hardwareApi.create(body);
        requests.delete(key);
        toast.success('Команда создана · ' + commandLabels[command.status]);
        await refresh();
      } catch (error) {
        void refresh();
        throw error;
      }
    },
    [refresh, requests],
  );

  function describe(next: SelectedAction): ActionPrompt {
    if (next.type === 'move') {
      const { order } = next;
      const key = promptKey(
        'move',
        order.orderId,
        next.deviceId + '/' + (order.delivery?.deliveryId ?? 'first'),
      );
      const station = device?.mappings.find(
        (m) => m.tableNumber === order.tableNumber,
      )?.station;
      const fresh = rows.find((r) => r.orderId === order.orderId);
      const changed =
        !board.isSuccess ||
        view !== 'READY' ||
        !fresh ||
        fresh.tableNumber !== order.tableNumber ||
        fresh.delivery?.deliveryId !== order.delivery?.deliveryId ||
        next.deviceId !== deviceId ||
        station !== next.station;
      return {
        key,
        title: 'Отправить заказ #' + order.orderId,
        description:
          'Столик ' +
          order.tableNumber +
          (next.station ? ' · станция ' + next.station : '') +
          ' · ' +
          (device?.name ?? 'Gateway') +
          (motionBlock ? '' : '. Готовность подтверждена сервером.'),
        confirmLabel: 'Подтвердить отправку',
        disabled: changed
          ? 'Заказ или целевое устройство изменились. Проверьте список.'
          : (motionBlock ??
            (!station
              ? 'Для этого столика нет станции выбранного конвейера.'
              : undefined)),
        run: () =>
          create(
            {
              action: 'MOVE_TO_TABLE',
              orderId: order.orderId,
              deviceId: next.deviceId,
            },
            key,
          ),
      };
    }
    if (next.type === 'arrival' || next.type === 'pickup') {
      const arrival = next.type === 'arrival';
      const delivery = next.order.delivery!;
      const live = rows.find((r) => r.orderId === next.order.orderId)?.delivery;
      return {
        key: promptKey(next.type, delivery.deliveryId),
        title: arrival ? 'Подтвердить прибытие' : 'Подтвердить получение',
        description:
          'Заказ #' +
          next.order.orderId +
          ' · столик ' +
          next.order.tableNumber +
          (arrival
            ? '. Убедитесь, что заказ физически прибыл к этому столику.'
            : ''),
        confirmLabel: arrival ? 'Заказ прибыл' : 'Заказ получен',
        disabled:
          !board.isSuccess ||
          live?.deliveryId !== delivery.deliveryId ||
          live.state !== (arrival ? 'TIMED_DONE' : 'ARRIVED') ||
          (arrival &&
            (view !== 'ACTIVE' ||
              deviceId !== live.deviceId ||
              !available ||
              device?.needsInspection))
            ? 'Проверьте состояние доставки и выбранный Gateway.'
            : undefined,
        run: async () => {
          await hardwareApi[next.type](delivery.deliveryId);
          await refresh();
        },
      };
    }
    if (next.type === 'cancel')
      return {
        key: promptKey('cancel', next.command.commandId),
        title: 'Отменить команду',
        description: 'Отмена доступна, пока команда находится в очереди.',
        confirmLabel: 'Отменить команду',
        disabled:
          !commands.isSuccess ||
          !commands.data?.some(
            (c) =>
              c.commandId === next.command.commandId && c.status === 'QUEUED',
          )
            ? 'Команда уже покинула очередь.'
            : undefined,
        run: async () => {
          await hardwareApi.cancel(next.command.commandId);
          await refresh();
        },
      };
    const key = promptKey(next.type, next.deviceId);
    const stop = next.type === 'REQUEST_STOP';
    return {
      key,
      title: commandTitles[next.type],
      description: stop
        ? 'Запрос передаётся через сеть. При опасности используйте аппаратную кнопку остановки.'
        : 'Gateway получит запрос состояния от сервера.',
      confirmLabel: stop ? 'Отправить запрос остановки' : 'Запросить состояние',
      disabled:
        !available ||
        deviceId !== next.deviceId ||
        device?.connectionStatus !== 'ONLINE' ||
        !device.serialConnected ||
        !device.supportedActions.includes(stop ? 'STOP' : 'STATUS')
          ? 'Устройство сейчас не поддерживает этот запрос.'
          : undefined,
      run: () => create({ action: next.type, deviceId: next.deviceId }, key),
    };
  }
  function open(next: SelectedAction) {
    setSelection(next);
    action.open(describe(next));
  }
  const current = selection && action.prompt ? describe(selection) : undefined;
  const settings = view === 'SETTINGS';
  const ids = settings
    ? controllerPreferenceKeys
    : boardShown
      ? [
          ...rows.map((r) => String(r.orderId)),
          ...(board.hasNextPage ? ['more'] : []),
        ]
      : [...(commands.data?.map((c) => c.commandId) ?? []), 'status', 'stop'];
  const navRoot = useRef<HTMLDivElement>(null);
  const nav = useSelection(
    navRoot,
    ids,
    view,
    hardware.phase === 'bound' && !hardware.prefs.testing,
  );
  function cycle(offset: number) {
    const index = views.findIndex(([key]) => key === view) + offset;
    if (index < 0) navigate('/kitchen');
    else if (index >= views.length) navigate('/kitchen/stop-list');
    else setView(views[index][0]);
  }
  function chooseRow(row: BoardRow) {
    if (view === 'READY' && deviceId)
      open({
        type: 'move',
        order: row,
        deviceId,
        station: device?.mappings.find((m) => m.tableNumber === row.tableNumber)
          ?.station,
      });
    else if (view === 'ACTIVE' && row.delivery?.state === 'TIMED_DONE')
      open({ type: 'arrival', order: row });
    else if (view === 'ARRIVED') open({ type: 'pickup', order: row });
    else setHistoryOrder(row.orderId);
  }
  function choose(id: string | undefined) {
    if (!id) return;
    if (settings) {
      const key = controllerPreferenceKeys.find((k) => k === id);
      if (key) hardware.setPref(key, !hardware.prefs[key]);
    } else if (boardShown) {
      if (id === 'more') {
        void board.fetchNextPage();
        return;
      }
      const row = rows.find((r) => String(r.orderId) === id);
      if (row && board.isSuccess) chooseRow(row);
    } else if (id === 'status' || id === 'stop')
      open({
        type: id === 'status' ? 'REQUEST_STATUS' : 'REQUEST_STOP',
        deviceId,
      });
    else {
      const command = commands.data?.find((c) => c.commandId === id);
      if (command?.status === 'QUEUED') open({ type: 'cancel', command });
      else if (command?.orderId) setHistoryOrder(command.orderId);
    }
  }
  useControllerInput({
    key:
      action.prompt?.key ??
      (historyOrder ? 'delivery-attempts/' + historyOrder : 'conveyor/' + view),
    label:
      action.prompt?.title ??
      (historyOrder
        ? 'Доставки заказа'
        : views.find(([key]) => key === view)![1]),
    hints: action.prompt
      ? confirmHints
      : historyOrder
        ? { ...confirmHints, YES: 'Закрыть' }
        : { ...listHints, YES: settings ? 'Переключить' : 'Открыть' },
    modal: !!action.prompt || !!historyOrder,
    repeat: !action.prompt && !historyOrder,
    handle(button) {
      if (action.prompt) {
        const step = intent('confirmation', button);
        if (step === 'confirm') action.submit(current);
        if (step === 'back') action.close();
        return;
      }
      if (historyOrder) {
        if (button === 'NO' || button === 'YES') setHistoryOrder(undefined);
        return;
      }
      const step = intent('list', button);
      if (step === 'previous' || step === 'next')
        nav.step(step === 'previous' ? -1 : 1);
      else if (step === 'select') choose(nav.selected);
      else if (step === 'forward') cycle(1);
      else if (step === 'back') cycle(-1);
    },
  });

  return (
    <div className="hw-workspace">
      <header className="hw-heading">
        <div>
          <h1>Конвейер</h1>
          <p>Готовые заказы, станции и состояние оборудования.</p>
        </div>
        <div className="hw-actions">
          <label className="hw-field">
            Gateway
            <select
              value={deviceId}
              onChange={(e) => setChosen(e.target.value)}
            >
              {!device && <option value="">Выберите устройство</option>}
              {devices.data?.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.name}
                  {d.revoked ? ' · отозван' : ''}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="secondary"
            size="icon"
            aria-label="Обновить оборудование"
            onClick={() => void refresh()}
          >
            <RefreshCw size={18} />
          </Button>
        </div>
      </header>
      <div className="hw-top">
        <DeviceStatus device={device} fresh={available} />
        <Stations
          device={device}
          fresh={available}
          target={active?.targetStation}
          order={active?.orderId}
        />
        <ControllerPanel
          device={available ? device : undefined}
          boundDeviceName={
            devices.data?.find((d) => d.deviceId === hardware.control?.deviceId)
              ?.name
          }
          username={username}
        />
      </div>
      <nav className="hw-tabs" aria-label="Разделы конвейера">
        {views.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={key === view ? 'page' : undefined}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div ref={navRoot} className="hw-panel hw-content">
        {boardShown ? (
          <>
            <h2>
              <ListChecks size={21} />
              {views.find(([key]) => key === view)![1]}
            </h2>
            {board.isError && (
              <p className="hw-notice" role="alert">
                {hardwareError(board.error)}{' '}
                <Button
                  variant="secondary"
                  onClick={() => void board.refetch()}
                >
                  Повторить
                </Button>
              </p>
            )}
            {board.isPending ? (
              <p role="status">Загружаем доставки…</p>
            ) : !rows.length && !board.isError ? (
              <p className="hw-empty">Здесь пока нет заказов.</p>
            ) : null}
            <div className="hw-rows">
              {rows.map((row) => {
                const mapped = device?.mappings.find(
                  (m) => m.tableNumber === row.tableNumber,
                );
                const blocked =
                  !board.isSuccess ||
                  (view === 'READY' && (!!motionBlock || !mapped));
                return (
                  <article
                    className="hw-row"
                    key={row.orderId}
                    {...nav.marker(String(row.orderId))}
                  >
                    <div>
                      <h3>
                        Заказ #{row.orderId} · столик {row.tableNumber}
                      </h3>
                      <p className="hw-meta">
                        <Clock3 size={14} />
                        {clockLabel(row.completedAt)}
                        {mapped ? ' · станция ' + mapped.station : ''}
                      </p>
                    </div>
                    <span className="hw-pill" data-state={row.delivery?.state}>
                      {deliveryLabels[row.delivery?.state ?? 'NOT_REQUESTED']}
                    </span>
                    <div className="hw-actions">
                      {view === 'READY' && (
                        <Button
                          disabled={blocked}
                          onClick={() => chooseRow(row)}
                        >
                          <Truck size={16} />
                          Отправить
                        </Button>
                      )}
                      {view === 'ACTIVE' &&
                        row.delivery?.state === 'TIMED_DONE' && (
                          <Button
                            disabled={
                              blocked ||
                              !available ||
                              deviceId !== row.delivery.deviceId ||
                              device?.needsInspection
                            }
                            onClick={() => chooseRow(row)}
                          >
                            Подтвердить прибытие
                          </Button>
                        )}
                      {view === 'ARRIVED' && (
                        <Button
                          disabled={blocked}
                          onClick={() => chooseRow(row)}
                        >
                          Отметить получение
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        onClick={() => {
                          nav.select(String(row.orderId));
                          setHistoryOrder(row.orderId);
                        }}
                      >
                        История
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
            {view === 'READY' && motionBlock && rows.length > 0 && (
              <p className="hw-meta">{motionBlock}</p>
            )}
            {view === 'READY' &&
              rows.some(
                (r) =>
                  !device?.mappings.some(
                    (m) => m.tableNumber === r.tableNumber,
                  ),
              ) && (
                <p className="hw-meta">
                  Столики без назначенной станции недоступны для отправки с
                  выбранного Gateway.
                </p>
              )}
            {board.hasNextPage && (
              <Button
                variant="secondary"
                {...nav.marker('more')}
                disabled={board.isFetchingNextPage}
                onClick={() => void board.fetchNextPage()}
              >
                Загрузить ещё
              </Button>
            )}
          </>
        ) : settings ? (
          <>
            <h2>
              <Settings2 size={21} />
              Настройки пульта
            </h2>
            <div className="hw-settings">
              {controllerPreferenceKeys.map((key) => (
                <label key={key} {...nav.marker(key)}>
                  <input
                    type="checkbox"
                    checked={hardware.prefs[key]}
                    onChange={(e) => hardware.setPref(key, e.target.checked)}
                  />
                  {preferenceLabels[key]}
                </label>
              ))}
            </div>
            {hardware.prefs.testing && (
              <p className="hw-notice" role="status">
                Кнопки обновляют индикаторы. Снимите флажок, чтобы вернуться к
                управлению кухней.
              </p>
            )}
          </>
        ) : (
          <>
            <h2>
              <ListChecks size={21} />
              Команды устройства
            </h2>
            <div className="hw-actions">
              <Button
                variant="secondary"
                {...nav.marker('status')}
                disabled={
                  !available ||
                  device?.connectionStatus !== 'ONLINE' ||
                  !device.serialConnected ||
                  !device.supportedActions.includes('STATUS')
                }
                onClick={() => choose('status')}
              >
                Запросить состояние
              </Button>
              <Button
                variant="secondary"
                className="hw-critical"
                {...nav.marker('stop')}
                disabled={
                  !available ||
                  device?.connectionStatus !== 'ONLINE' ||
                  !device.serialConnected ||
                  !device.supportedActions.includes('STOP')
                }
                onClick={() => choose('stop')}
              >
                Программный стоп
              </Button>
            </div>
            {commands.isError && (
              <p className="hw-notice" role="alert">
                {hardwareError(commands.error)}
              </p>
            )}
            <div className="hw-rows">
              {commands.data?.map((c) => (
                <article
                  key={c.commandId}
                  className="hw-row"
                  {...nav.marker(c.commandId)}
                >
                  <div>
                    <h3>
                      {commandTitles[c.action]}
                      {c.orderId ? ' · заказ #' + c.orderId : ''}
                    </h3>
                    <p className="hw-meta">
                      {clockLabel(c.createdAt)}
                      {c.errorCode ? ' · ' + c.errorCode : ''}
                    </p>
                  </div>
                  <span className="hw-pill" data-state={c.status}>
                    {commandLabels[c.status]}
                  </span>
                  {c.status === 'QUEUED' && (
                    <Button
                      variant="secondary"
                      onClick={() => choose(c.commandId)}
                    >
                      Отменить
                    </Button>
                  )}
                </article>
              ))}
            </div>
            {!commands.data?.length && !commands.isError && (
              <p className="hw-empty">Нет команд для выбранного Gateway.</p>
            )}
          </>
        )}
      </div>
      <ConfirmAction action={action} current={current} />
      {historyOrder !== undefined && (
        <DeliveryAttempts
          order={historyOrder}
          deliveries={attempts.data}
          error={attempts.error}
          loading={attempts.isPending}
          close={() => setHistoryOrder(undefined)}
        />
      )}
    </div>
  );
}

import { Dialog } from '../../shared/components/ui/dialog';
import type { Delivery } from '../../features/hardware/schemas';
function DeliveryAttempts({
  order,
  deliveries,
  error,
  loading,
  close,
}: {
  order: number;
  deliveries?: Delivery[];
  error: unknown;
  loading: boolean;
  close(): void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={'История заказа #' + order}
    >
      {loading && <p role="status">Загружаем попытки…</p>}
      {error ? (
        <p className="hw-notice" role="alert">
          {hardwareError(error)}
        </p>
      ) : deliveries?.length === 0 ? (
        <p>Отправок ещё не было.</p>
      ) : null}
      <ul className="hw-attempts">
        {deliveries?.map((d) => (
          <li key={d.deliveryId}>
            <b>
              Попытка {d.attempt} · {deliveryLabels[d.state]}
            </b>
            <small>
              {clockLabel(d.updatedAt)}
              {d.inspectionResolvedAt ? ' · проверка завершена' : ''}
            </small>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={close}>
        Готово
      </Button>
    </Dialog>
  );
}
