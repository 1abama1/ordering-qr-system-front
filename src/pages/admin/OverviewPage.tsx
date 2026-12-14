import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChefHat, QrCode, UtensilsCrossed } from 'lucide-react';
import {
  ordersOptions,
  staffMenuOptions,
  tablesOptions,
} from '../../features/menu/queries';
import { ErrorState, Loading } from '../../shared/components/feedback/Feedback';

export default function OverviewPage() {
  const orders = useQuery(ordersOptions);
  const menu = useQuery(staffMenuOptions);
  const tables = useQuery(tablesOptions);

  const error = orders.error || menu.error || tables.error;
  const pending = orders.data?.filter(
    (order) => order.status === 'PENDING',
  ).length;
  const cooking = orders.data?.filter(
    (order) => order.status === 'COOKING',
  ).length;
  const stopped = menu.data?.filter((item) => !item.isAvailable).length;
  const activeTables = tables.data?.filter((table) => table.isActive).length;

  return (
    <>
      <header className="page-heading">
        <h1>Обзор ресторана</h1>
        <Link className="button button-primary" to="/kitchen">
          Открыть кухню <ArrowUpRight size={18} />
        </Link>
      </header>
      {error && (
        <ErrorState
          compact
          error={error}
          retry={() =>
            void Promise.all([
              orders.refetch(),
              menu.refetch(),
              tables.refetch(),
            ])
          }
        />
      )}
      {orders.isPending && menu.isPending && tables.isPending ? (
        <Loading />
      ) : (
        <div className="overview">
          <section className="overview-kitchen">
            <header>
              <h2>
                <ChefHat size={21} aria-hidden /> Активные заказы
              </h2>
              <Link to="/kitchen">
                К очереди <ArrowUpRight size={16} />
              </Link>
            </header>
            <dl>
              <div>
                <dt>Всего</dt>
                <dd>{orders.data?.length ?? '—'}</dd>
              </div>
              <div>
                <dt>Ожидают</dt>
                <dd>{pending ?? '—'}</dd>
              </div>
              <div>
                <dt>Готовятся</dt>
                <dd>{cooking ?? '—'}</dd>
              </div>
            </dl>
          </section>
          <section className="overview-row">
            <h2>
              <UtensilsCrossed size={20} aria-hidden /> Меню
            </h2>
            <dl>
              <div>
                <dt>Блюд всего</dt>
                <dd>{menu.data?.length ?? '—'}</dd>
              </div>
              <div>
                <dt>В стоп-листе</dt>
                <dd>{stopped ?? '—'}</dd>
              </div>
            </dl>
            <div className="overview-links">
              <Link to="/admin/menu">
                Управление меню <ArrowUpRight size={16} />
              </Link>
              <Link to="/kitchen/stop-list">
                Стоп-лист <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>
          <section className="overview-row">
            <h2>
              <QrCode size={20} aria-hidden /> Столики
            </h2>
            <dl>
              <div>
                <dt>Всего</dt>
                <dd>{tables.data?.length ?? '—'}</dd>
              </div>
              <div>
                <dt>Активны</dt>
                <dd>{activeTables ?? '—'}</dd>
              </div>
            </dl>
            <div className="overview-links">
              <Link to="/admin/tables">
                Столики и QR-коды <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
