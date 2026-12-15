import { useRef } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  ChefHat,
  RadioTower,
  LayoutDashboard,
  LogOut,
  UtensilsCrossed,
} from 'lucide-react';
import { env } from '../../shared/config/env';
import { useAuth } from '../../features/auth/store';
import { RealtimeProvider } from '../../features/realtime/Provider';
import { Button } from '../../shared/components/ui/button';
import { Connection } from '../../shared/components/feedback/Connection';
import { HardwareProvider } from '../../features/hardware/HardwareProvider';
import {
  ControllerHints,
  ControllerPanel,
} from '../../features/hardware/ControllerPanel';
import '../../features/hardware/hardware.css';
export default function StaffLayout() {
  const { session, logout } = useAuth();
  const main = useRef<HTMLElement>(null);
  if (!session) return null;
  return (
    <RealtimeProvider session={session}>
      <HardwareProvider>
        <div className="kitchen-shell">
          <header className="kitchen-header">
            <Link className="brand" to="/kitchen">
              <span className="brand-mark">
                <ChefHat size={24} />
              </span>
              <span>
                {env.restaurant}
                <small>Кухонный дисплей</small>
              </span>
            </Link>
            <nav aria-label="Разделы кухни">
              <NavLink to="/kitchen" end>
                <ChefHat size={17} />
                Заказы
              </NavLink>
              <NavLink to="/kitchen/stop-list">
                <UtensilsCrossed size={17} />
                Стоп-лист
              </NavLink>
              <NavLink to="/kitchen/conveyor">
                <RadioTower size={17} />
                Конвейер
              </NavLink>
              {session.staff.role === 'ADMIN' && (
                <Link to="/admin">
                  <LayoutDashboard size={17} />
                  Управление
                </Link>
              )}
            </nav>
            <div className="header-actions">
              <Connection />
              <span className="staff-name">{session.staff.username}</span>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Выйти"
                onClick={logout}
              >
                <LogOut size={19} />
              </Button>
            </div>
          </header>
          <main className="kitchen-main" ref={main} tabIndex={-1}>
            <ControllerPanel
              key={session.staff.id}
              staffId={session.staff.id}
              focusKitchen={() => main.current?.focus({ preventScroll: true })}
            />
            <Outlet />
          </main>
          <ControllerHints />
        </div>
      </HardwareProvider>
    </RealtimeProvider>
  );
}
