import { Link } from 'react-router-dom';
import { ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useQr } from '../../features/qr-session/context';
import { useCart } from '../../features/cart/store';
import { env } from '../../shared/config/env';
import { Connection } from '../../shared/components/feedback/Connection';
export function GuestHeader() {
  const { session } = useQr();
  const lines = useCart((s) => s.lines);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <header className="guest-header">
      <div className="guest-header-inner">
        <Link className="brand" to="/">
          <span className="brand-mark">
            <UtensilsCrossed size={20} aria-hidden />
          </span>
          <span>{env.restaurant}</span>
        </Link>
        {session && (
          <div className="header-actions">
            <Connection />
            <span className="table-badge">
              Столик <b>{session.tableNumber}</b>
            </span>
            <Link
              className="cart-icon"
              to="/cart"
              aria-label={`Корзина, ${count} блюд`}
            >
              <ShoppingBag size={19} aria-hidden />
              {count > 0 && <span>{count}</span>}
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
