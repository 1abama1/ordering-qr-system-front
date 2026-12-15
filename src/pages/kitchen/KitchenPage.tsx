import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ChefHat, Clock3, Maximize, Volume2 } from 'lucide-react';
import { ordersOptions } from '../../features/menu/queries';
import { enableSound } from '../../features/kitchen/sound';
import { api } from '../../shared/api/client';
import type { Order } from '../../shared/api/contracts';
import { elapsed, elapsedLabel, money } from '../../shared/lib/money';
import { errorMessage } from '../../shared/api/errors';
import { Button } from '../../shared/components/ui/button';
import { Dialog } from '../../shared/components/ui/dialog';
import {
  useControllerInput,
  useHardware,
} from '../../features/hardware/context';
import { ConfirmAction } from '../../features/hardware/ConfirmAction';
import {
  useConfirmAction,
  type ActionPrompt,
} from '../../features/hardware/confirm';
import { confirmHints, listHints } from '../../features/hardware/input';
import { intent, useSelection } from '../../features/hardware/navigation';
import { invalidateDeliveries } from '../../features/hardware/realtime';
import {
  Empty,
  ErrorState,
  Loading,
} from '../../shared/components/feedback/Feedback';
function OrderCard({
  order,
  now,
  fresh,
  selected,
  busy,
  processing,
  update,
  select,
}: {
  order: Order;
  now: number;
  fresh: boolean;
  selected: boolean;
  busy: boolean;
  processing: boolean;
  update(action: 'cook' | 'complete'): void;
  select(): void;
}) {
  const age = elapsed(order.createdAt, now);
  return (
    <article
      className={`order-card ${fresh ? 'new-order' : ''}`}
      data-controller-selected={selected || undefined}
      onFocus={select}
      aria-busy={processing || undefined}
    >
      <div className="order-card-head">
        <div>
          <span className="order-number">
            Заказ #{order.id}
            {fresh && <b className="order-new">Новый</b>}
          </span>
          <h3>
            Столик <b>{order.tableNumber}</b>
          </h3>
        </div>
        <span
          className={`order-timer ${age >= 600 ? 'late' : age >= 300 ? 'attention' : ''}`}
        >
          <Clock3 size={14} />
          {elapsedLabel(age)}
          {age >= 600 && <b>Просрочен</b>}
        </span>
      </div>
      <div className="order-items">
        {order.items.map((i) => (
          <div key={i.menuItemId}>
            <strong>
              {i.quantity}
              <small>×</small>
            </strong>
            <span>{i.menuItemName}</span>
          </div>
        ))}
      </div>
      <div className="order-meta">
        <span>
          {new Intl.DateTimeFormat('ru', {
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(order.createdAt))}
        </span>
        <span>{money(order.totalAmount)}</span>
      </div>
      {processing && (
        <p className="order-pending" role="status">
          Обновляем заказ…
        </p>
      )}
      <div className="order-actions">
        {order.status === 'PENDING' && (
          <Button disabled={busy} onClick={() => update('cook')}>
            <ChefHat size={18} />
            Начать готовить
          </Button>
        )}
        <Button
          variant={order.status === 'COOKING' ? 'default' : 'secondary'}
          disabled={busy}
          onClick={() => update('complete')}
        >
          <Check size={18} />
          Завершить заказ
        </Button>
      </div>
    </article>
  );
}
export default function KitchenPage() {
  const orders = useQuery(ordersOptions);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hardware = useHardware();
  const [column, setColumn] = useState<'PENDING' | 'COOKING'>('PENDING');
  const [detail, setDetail] = useState<{
    id: number;
    version: number;
    mode: 'actions' | 'details';
  }>();
  const [choice, setChoice] = useState(0);
  const [selectedAction, setSelectedAction] = useState<{
    id: number;
    version: number;
    action: 'cook' | 'complete';
  }>();
  const confirmation = useConfirmAction();
  const mutation = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: number;
      action: 'cook' | 'complete';
    }) => (action === 'cook' ? api.cooking(id) : api.complete(id)),
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ordersOptions.queryKey }),
        invalidateDeliveries(qc),
      ]);
    },
  });
  const navRoot = useRef<HTMLDivElement>(null);
  const controllerVisible =
    hardware.phase === 'bound' && !hardware.prefs.testing;
  const selections = useSelection(
    navRoot,
    orders.data?.filter((o) => o.status === column).map((o) => String(o.id)) ??
      [],
    column,
    controllerVisible,
  );
  const focused = orders.data?.find(
    (o) => String(o.id) === selections.selected,
  );
  const detailOrder = orders.isSuccess
    ? orders.data.find(
        (o) => o.id === detail?.id && o.version === detail.version,
      )
    : undefined;
  const options: ('cook' | 'complete' | 'details')[] =
    detailOrder?.status === 'PENDING'
      ? ['cook', 'complete', 'details']
      : ['complete', 'details'];
  const labels = {
    cook: 'Начать готовить',
    complete: 'Завершить заказ',
    details: 'Посмотреть детали',
  };
  function promptFor(target: NonNullable<typeof selectedAction>): ActionPrompt {
    const live =
      orders.isSuccess &&
      orders.data.find(
        (o) => o.id === target.id && o.version === target.version,
      );
    return {
      key: 'order/' + target.id + '/' + target.version + '/' + target.action,
      title: labels[target.action],
      description:
        'Заказ #' + target.id + (live ? ' · столик ' + live.tableNumber : ''),
      confirmLabel: labels[target.action],
      disabled:
        !live ||
        (target.action === 'cook' && live.status !== 'PENDING') ||
        mutation.isPending
          ? 'Заказ обновился или уже обрабатывается.'
          : undefined,
      run: () => mutation.mutateAsync(target),
    };
  }
  function choose(action: (typeof options)[number]) {
    if (!detailOrder) return;
    if (action === 'details') {
      setDetail({
        id: detailOrder.id,
        version: detailOrder.version,
        mode: 'details',
      });
      return;
    }
    const target = { id: detailOrder.id, version: detailOrder.version, action };
    setDetail(undefined);
    setSelectedAction(target);
    confirmation.open(promptFor(target));
  }
  const current =
    confirmation.prompt && selectedAction
      ? promptFor(selectedAction)
      : undefined;
  const orderDialog = detail
    ? 'order/' + detail.id + '/' + detail.mode
    : undefined;
  useControllerInput({
    key: confirmation.prompt?.key ?? orderDialog ?? 'kitchen/' + column,
    label: confirmation.prompt
      ? 'Подтверждение заказа'
      : detail
        ? detail.mode === 'details'
          ? 'Детали заказа'
          : 'Действия с заказом'
        : column === 'PENDING'
          ? 'Новые заказы'
          : 'Готовятся',
    hints: confirmation.prompt
      ? confirmHints
      : detail?.mode === 'actions'
        ? {
            ...listHints,
            LEFT: 'Предыдущее действие',
            RIGHT: 'Следующее действие',
          }
        : detail
          ? { ...confirmHints, YES: 'К действиям' }
          : listHints,
    modal: confirmation.prompt?.key ?? orderDialog,
    selectedOrder:
      selectedAction && confirmation.prompt
        ? selectedAction.id
        : (detail?.id ?? focused?.id),
    repeat: !confirmation.prompt && !detail,
    handle(button) {
      if (confirmation.prompt) {
        const step = intent('confirmation', button);
        if (step === 'confirm') confirmation.submit(current);
        if (step === 'back') confirmation.close();
        return;
      }
      if (detail) {
        if (detail.mode === 'details') {
          if (button === 'YES' || button === 'NO' || button === 'LEFT')
            setDetail({ ...detail, mode: 'actions' });
          return;
        }
        const step = intent('actions', button);
        if (step === 'back') setDetail(undefined);
        else if (step === 'previous' || step === 'next')
          setChoice((v) =>
            Math.max(
              0,
              Math.min(options.length - 1, v + (step === 'next' ? 1 : -1)),
            ),
          );
        else if (step === 'select' && options[choice]) choose(options[choice]);
        return;
      }
      const step = intent('list', button);
      if (step === 'previous' || step === 'next')
        selections.step(step === 'next' ? 1 : -1);
      else if (step === 'forward') {
        if (column === 'PENDING') setColumn('COOKING');
        else navigate('/kitchen/conveyor');
      } else if (step === 'back') {
        if (column === 'COOKING') setColumn('PENDING');
        else if (button === 'LEFT') navigate('/kitchen/stop-list');
      } else if (step === 'select' && focused && orders.isSuccess) {
        setChoice(0);
        setDetail({
          id: focused.id,
          version: focused.version,
          mode: 'actions',
        });
      }
    },
  });
  const [now, setNow] = useState(Date.now),
    [sound, setSound] = useState(false),
    [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const listener = (e: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === 'number') {
        setFresh(e.detail);
        clearTimeout(timer);
        timer = setTimeout(() => setFresh(null), 8000);
      }
    };
    window.addEventListener('restaurant:new-order', listener);
    return () => {
      window.removeEventListener('restaurant:new-order', listener);
      clearTimeout(timer);
    };
  }, []);
  const lanes = [
    { id: 'kitchen-pending', label: 'Новые заказы', status: 'PENDING' },
    { id: 'kitchen-cooking', label: 'Готовятся', status: 'COOKING' },
  ] as const;
  const board = lanes.map((lane) => ({
    ...lane,
    orders: orders.data?.filter((order) => order.status === lane.status) ?? [],
  }));

  return (
    <>
      <div className="kds-heading">
        <div>
          <h1>Заказы кухни</h1>
          <p className="muted">
            По времени поступления ·{' '}
            {new Intl.DateTimeFormat('ru', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }).format(now)}
          </p>
        </div>
        <div className="kds-tools">
          <Link className="button button-secondary" to="/kitchen/conveyor">
            Готовы к отправке
          </Link>
          <Button
            variant="secondary"
            aria-pressed={sound}
            onClick={() => {
              void enableSound()
                .then(() => setSound(true))
                .catch(() => toast.error('Браузер не разрешил звук'));
            }}
          >
            <Volume2 size={17} />
            {sound ? 'Звук включён' : 'Включить звук'}
          </Button>
          {document.fullscreenEnabled && (
            <Button
              variant="secondary"
              size="icon"
              aria-label="Полный экран"
              onClick={() => {
                const promise = document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen();
                void promise.catch(() =>
                  toast.error('Полноэкранный режим недоступен'),
                );
              }}
            >
              <Maximize size={18} />
            </Button>
          )}
        </div>
      </div>
      {orders.isError && (
        <ErrorState
          compact
          error={orders.error}
          retry={() => {
            void orders.refetch();
          }}
        />
      )}
      {orders.isPending ? (
        <Loading label="Синхронизируем заказы…" />
      ) : (
        <div className="kds-board">
          <nav className="kds-lane-links" aria-label="Очереди заказов">
            {board.map(({ id, label, orders }) => (
              <a href={`#${id}`} key={id}>
                {label} <b>{orders.length}</b>
              </a>
            ))}
          </nav>
          <div className="kanban" ref={navRoot}>
            {board.map(({ id, label, status, orders: list }) => (
              <section
                className={`kanban-column ${status.toLowerCase()}`}
                key={status}
                id={id}
                aria-labelledby={`${id}-title`}
                data-controller-active={
                  (controllerVisible && status === column) || undefined
                }
              >
                <div className="kanban-title">
                  <h2 id={`${id}-title`}>{label}</h2>
                  <b>{list.length}</b>
                </div>
                {list.length ? (
                  <div className="order-grid">
                    {list.map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        now={now}
                        fresh={fresh === order.id}
                        selected={
                          selections.marker(String(order.id))[
                            'data-controller-selected'
                          ] === 'true'
                        }
                        busy={mutation.isPending}
                        processing={
                          mutation.isPending &&
                          mutation.variables.id === order.id
                        }
                        select={() => {
                          setColumn(status);
                          selections.select(
                            String(order.id),
                            status,
                            list.map((item) => String(item.id)),
                          );
                        }}
                        update={(action) =>
                          mutation.mutate(
                            { id: order.id, action },
                            { onError: (e) => toast.error(errorMessage(e)) },
                          )
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <Empty
                    title={
                      status === 'PENDING'
                        ? 'Все заказы приняты'
                        : 'Пока ничего не готовится'
                    }
                    text={
                      status === 'PENDING'
                        ? 'Новые заказы появятся здесь автоматически.'
                        : 'Начните приготовление в соседней колонке.'
                    }
                  />
                )}
              </section>
            ))}
          </div>
        </div>
      )}
      {detail && (
        <Dialog
          open
          controllerContext={orderDialog}
          title={'Заказ #' + detail.id}
          description={
            detail.mode === 'details' ? 'Состав заказа' : 'Выберите действие'
          }
          onOpenChange={(open) => {
            if (!open) setDetail(undefined);
          }}
        >
          {!detailOrder ? (
            <p className="hw-notice" role="alert">
              Заказ изменился. Закройте окно и проверьте список.
            </p>
          ) : detail.mode === 'details' ? (
            <ul className="hw-attempts">
              {detailOrder.items.map((item) => (
                <li key={item.menuItemId}>
                  {item.quantity} × {item.menuItemName}
                </li>
              ))}
            </ul>
          ) : (
            <div className="hw-settings">
              {options.map((option, index) => (
                <Button
                  key={option}
                  variant="secondary"
                  data-controller-selected={
                    (controllerVisible && index === choice) || undefined
                  }
                  disabled={mutation.isPending}
                  onClick={() => choose(option)}
                >
                  {labels[option]}
                </Button>
              ))}
            </div>
          )}
        </Dialog>
      )}
      <ConfirmAction action={confirmation} current={current} />
    </>
  );
}
