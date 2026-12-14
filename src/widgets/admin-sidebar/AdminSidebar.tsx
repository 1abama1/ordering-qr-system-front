import { useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  ChevronDown,
  Grid2X2,
  QrCode,
  Cpu,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { Button } from '../../shared/components/ui/button';
import { env } from '../../shared/config/env';
const links = [
  { to: '/admin', label: 'Обзор ресторана', icon: LayoutDashboard },
  { to: '/admin/menu', label: 'Меню и блюда', icon: UtensilsCrossed },
  { to: '/admin/categories', label: 'Категории', icon: Grid2X2 },
  { to: '/admin/tables', label: 'Столики и QR', icon: QrCode },
  { to: '/admin/staff', label: 'Команда', icon: UsersRound },
  { to: '/admin/hardware', label: 'Оборудование', icon: Cpu },
];
export function AdminSidebar() {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  function closeNavigation() {
    if (!expanded) return;
    setExpanded(false);
    if (toggle.current?.getClientRects().length) toggle.current.focus();
  }

  return (
    <aside
      className="admin-sidebar"
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeNavigation();
      }}
    >
      <div className="admin-sidebar-top">
        <NavLink className="brand" to="/admin">
          <span className="brand-mark">
            <UtensilsCrossed size={23} />
          </span>
          <span>
            {env.restaurant}
            <small>Управление рестораном</small>
          </span>
        </NavLink>
        <Button
          ref={toggle}
          className="admin-nav-toggle"
          variant="ghost"
          aria-expanded={expanded}
          aria-controls="admin-nav"
          onClick={() => setExpanded(!expanded)}
        >
          Разделы <ChevronDown size={16} aria-hidden />
        </Button>
      </div>
      <nav
        id="admin-nav"
        aria-label="Управление рестораном"
        data-expanded={expanded}
      >
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/admin'}
            onClick={closeNavigation}
          >
            <Icon size={19} />
            {label}
          </NavLink>
        ))}
        <NavLink
          className="sidebar-kitchen"
          to="/kitchen"
          onClick={closeNavigation}
        >
          <ClipboardList size={19} />
          Кухня
        </NavLink>
      </nav>
    </aside>
  );
}
