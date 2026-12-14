import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, ShoppingBag, X } from 'lucide-react';
import { useQr } from '../../features/qr-session/context';
import { useCatalog } from '../../features/menu/queries';
import { useCart, cartTotal } from '../../features/cart/store';
import { getAttempt } from '../../features/checkout/attempt';
import { money } from '../../shared/lib/money';
import {
  Empty,
  ErrorState,
  Loading,
} from '../../shared/components/feedback/Feedback';
import { MenuCard } from '../../widgets/menu-grid/MenuCard';
import { QrRequired } from './QrRequired';

export default function MenuPage() {
  const { session } = useQr();
  const catalog = useCatalog();
  const [category, setCategory] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const lines = useCart((s) => s.lines);
  if (!session) return <QrRequired />;
  if (catalog.isPending) return <Loading label="Загружаем меню…" />;
  if (!catalog.data)
    return (
      <ErrorState
        error={catalog.error}
        retry={() => {
          void catalog.refetch();
        }}
      />
    );

  const { menu, categories } = catalog.data;
  const selected = categories.find((c) => c.id === category);
  const term = search.trim().toLocaleLowerCase('ru');
  const active = menu.filter((item) => item.isActive);
  const filtered = active.filter(
    (item) =>
      (!selected || item.categoryId === selected.id) &&
      item.name.toLocaleLowerCase('ru').includes(term),
  );
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <section className="catalog">
      <header className="catalog-heading">
        <h1>Наше меню</h1>
        <div className="search" role="search">
          <Search size={18} aria-hidden />
          <input
            type="search"
            aria-label="Поиск блюд"
            placeholder="Найти блюдо"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Очистить поиск"
              onClick={() => setSearch('')}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>
      {catalog.isError && (
        <ErrorState
          compact
          error={catalog.error}
          retry={() => void catalog.refetch()}
        />
      )}
      {getAttempt() && (
        <Link className="notice warning pending-link" to="/cart">
          Нужно проверить результат предыдущего заказа <ArrowRight size={18} />
        </Link>
      )}
      <div className="catalog-layout">
        <nav className="categories" aria-label="Категории меню">
          <button
            type="button"
            aria-pressed={!selected}
            onClick={() => setCategory(null)}
          >
            Всё меню <span>{active.length}</span>
          </button>
          {categories.map((entry) => (
            <button
              type="button"
              key={entry.id}
              aria-pressed={selected?.id === entry.id}
              onClick={() => setCategory(entry.id)}
            >
              {entry.name}
            </button>
          ))}
        </nav>
        <div className="catalog-category-picker">
          <label htmlFor="guest-menu-category">Категория</label>
          <select
            id="guest-menu-category"
            value={selected?.id ?? ''}
            onChange={(event) =>
              setCategory(Number(event.target.value) || null)
            }
          >
            <option value="">Всё меню</option>
            {categories.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
        <div className="catalog-results">
          <h2
            className={term || selected ? 'catalog-results-title' : 'sr-only'}
          >
            {term ? 'Результаты поиска' : (selected?.name ?? 'Все блюда')}
          </h2>
          {filtered.length ? (
            <div className="menu-grid">
              {filtered.map((item) => (
                <MenuCard
                  key={item.id}
                  item={item}
                  category={
                    categories.find((entry) => entry.id === item.categoryId)
                      ?.name
                  }
                />
              ))}
            </div>
          ) : (
            <Empty
              title={
                term || selected ? 'Блюда не найдены' : 'В меню пока нет блюд'
              }
              text={
                term || selected
                  ? 'Попробуйте другой запрос или выберите другую категорию.'
                  : 'Уточните наличие блюд у сотрудника ресторана.'
              }
            />
          )}
        </div>
      </div>
      {count > 0 && (
        <Link
          className="checkout-bar"
          to="/cart"
          aria-label={`Ваш заказ, позиций: ${count}, ${money(cartTotal(lines, menu) / 100)}`}
        >
          <ShoppingBag size={20} aria-hidden />
          <span>
            Ваш заказ <b>{count}</b>
          </span>
          <strong>{money(cartTotal(lines, menu) / 100)}</strong>
          <ArrowRight size={18} aria-hidden />
        </Link>
      )}
    </section>
  );
}
