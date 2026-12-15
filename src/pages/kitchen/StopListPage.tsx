import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { toast } from 'sonner';
import { useCatalog, staffMenuOptions } from '../../features/menu/queries';
import { api } from '../../shared/api/client';
import type { MenuItem } from '../../shared/api/contracts';
import { errorMessage } from '../../shared/api/errors';
import { money } from '../../shared/lib/money';
import { Switch } from '../../shared/components/ui/switch';
import { ConfirmAction } from '../../features/hardware/ConfirmAction';
import {
  useConfirmAction,
  type ActionPrompt,
} from '../../features/hardware/confirm';
import {
  useControllerInput,
  useHardware,
} from '../../features/hardware/context';
import { confirmHints, listHints } from '../../features/hardware/input';
import { intent, useSelection } from '../../features/hardware/navigation';
import {
  Empty,
  ErrorState,
  Loading,
} from '../../shared/components/feedback/Feedback';
function StopRow({
  item,
  category,
  selected,
  busy,
  select,
  update,
}: {
  item: MenuItem;
  category?: string;
  selected: boolean;
  busy: boolean;
  select(): void;
  update(value: boolean): void;
}) {
  return (
    <div
      className="stop-row"
      onFocus={select}
      data-controller-selected={selected || undefined}
    >
      <div>
        <h3>{item.name}</h3>
        <span className="muted small">
          {category && category + ' · '}
          {money(item.price)}
        </span>
      </div>
      <span
        className={`badge ${!item.isActive ? '' : item.isAvailable ? 'available' : 'stopped'}`}
      >
        {!item.isActive
          ? 'Неактивно'
          : item.isAvailable
            ? 'В наличии'
            : 'Стоп-лист'}
      </span>
      <Switch
        checked={item.isAvailable}
        disabled={busy || !item.isActive}
        onCheckedChange={update}
        label={`Наличие: ${item.name}`}
      />
    </div>
  );
}
export default function StopListPage() {
  const menu = useQuery(staffMenuOptions),
    catalog = useCatalog();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hardware = useHardware();
  const confirm = useConfirmAction();
  const [target, setTarget] = useState<MenuItem>();
  const mutation = useMutation({
    mutationFn: ({ id, value }: { id: number; value: boolean }) =>
      api.availability(id, value),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: staffMenuOptions.queryKey }),
        qc.invalidateQueries({ queryKey: ['catalog'] }),
      ]);
      toast.success('Наличие обновлено');
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: staffMenuOptions.queryKey });
    },
  });
  const [search, setSearch] = useState(''),
    [onlyStop, setOnlyStop] = useState(false);
  const [category, setCategory] = useState('');
  const list =
    menu.data?.filter(
      (m) =>
        m.name
          .toLocaleLowerCase('ru')
          .includes(search.trim().toLocaleLowerCase('ru')) &&
        (!category || String(m.categoryId) === category) &&
        (!onlyStop || !m.isAvailable),
    ) ?? [];
  const navRoot = useRef<HTMLDivElement>(null);
  const selection = useSelection(
    navRoot,
    list.map((item) => String(item.id)),
    'stop-list',
    hardware.phase === 'bound' && !hardware.prefs.testing,
  );
  function describe(item: MenuItem): ActionPrompt {
    const live = list.find((row) => row.id === item.id);
    const value = !item.isAvailable;
    return {
      key: 'stop-list/' + item.id + '/' + item.version,
      title: value ? 'Вернуть блюдо в меню' : 'Добавить в стоп-лист',
      description: item.name,
      confirmLabel: value ? 'Вернуть в меню' : 'Добавить в стоп-лист',
      disabled:
        !menu.isSuccess ||
        !live?.isActive ||
        live.version !== item.version ||
        live.isAvailable !== item.isAvailable ||
        mutation.isPending
          ? 'Данные блюда изменились.'
          : undefined,
      run: () => mutation.mutateAsync({ id: item.id, value }),
    };
  }
  const current = target && confirm.prompt ? describe(target) : undefined;
  useControllerInput({
    key: confirm.prompt?.key ?? 'stop-list',
    label: confirm.prompt ? 'Действие с блюдом' : 'Стоп-лист',
    hints: confirm.prompt ? confirmHints : listHints,
    modal: confirm.prompt?.key,
    repeat: !confirm.prompt,
    handle(button) {
      if (confirm.prompt) {
        const step = intent('confirmation', button);
        if (step === 'confirm') confirm.submit(current);
        if (step === 'back') confirm.close();
        return;
      }
      const step = intent('list', button);
      if (step === 'previous' || step === 'next')
        selection.step(step === 'next' ? 1 : -1);
      else if (step === 'back') navigate('/kitchen/conveyor');
      else if (step === 'forward') navigate('/kitchen');
      else if (step === 'select' && menu.isSuccess) {
        const item = list.find((row) => String(row.id) === selection.selected);
        if (item?.isActive) {
          setTarget(item);
          confirm.open(describe(item));
        }
      }
    },
  });
  return (
    <>
      <div className="kds-heading">
        <div>
          <h1>Стоп-лист</h1>
          <p className="muted">
            Изменения появятся у гостей после подтверждения сервера.
          </p>
        </div>
        <span className="badge stopped">
          {menu.data?.filter((m) => !m.isAvailable).length ?? '—'} недоступно
        </span>
      </div>
      <div className="filter-bar">
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Поиск в стоп-листе"
            placeholder="Поиск блюда"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="Категория блюда"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">Все категории</option>
          {catalog.data?.categories.map((entry) => (
            <option value={entry.id} key={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={onlyStop}
            onChange={(e) => setOnlyStop(e.target.checked)}
          />
          Только стоп-лист
        </label>
      </div>
      {menu.isError && (
        <ErrorState
          error={menu.error}
          retry={() => {
            void menu.refetch();
          }}
        />
      )}
      {menu.isPending ? (
        <Loading />
      ) : list.length ? (
        <div className="stop-list" ref={navRoot}>
          {list.map((item) => (
            <StopRow
              key={item.id}
              item={item}
              selected={
                selection.marker(String(item.id))[
                  'data-controller-selected'
                ] === 'true'
              }
              busy={mutation.isPending}
              select={() => selection.select(String(item.id))}
              update={(value) =>
                mutation.mutate(
                  { id: item.id, value },
                  { onError: (e) => toast.error(errorMessage(e)) },
                )
              }
              category={
                catalog.data?.categories.find((c) => c.id === item.categoryId)
                  ?.name
              }
            />
          ))}
        </div>
      ) : (
        <Empty
          title="Блюда не найдены"
          text="Измените фильтры или добавьте блюда в панели администратора."
        />
      )}
      <ConfirmAction action={confirm} current={current} />
    </>
  );
}
