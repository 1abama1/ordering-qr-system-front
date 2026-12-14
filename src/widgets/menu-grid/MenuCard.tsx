import { useState } from 'react';
import { ChevronRight, Minus, Plus } from 'lucide-react';
import type { MenuItem } from '../../shared/api/contracts';
import { money } from '../../shared/lib/money';
import { Button } from '../../shared/components/ui/button';
import { FoodImage } from '../../shared/components/ui/food-image';
import { Dialog } from '../../shared/components/ui/dialog';
import { useCart } from '../../features/cart/store';
import { getAttempt } from '../../features/checkout/attempt';
export function QuantityControl({
  item,
  disabled = false,
}: {
  item: MenuItem;
  disabled?: boolean;
}) {
  const lines = useCart((s) => s.lines),
    change = useCart((s) => s.change);
  const quantity = lines.find((l) => l.menuItemId === item.id)?.quantity ?? 0;
  const locked = disabled || !!getAttempt();
  return quantity ? (
    <div className="quantity">
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Убрать одну порцию ${item.name}`}
        disabled={locked}
        onClick={() => change(item, -1)}
      >
        <Minus size={16} />
      </Button>
      <b aria-live="polite">{quantity}</b>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Добавить одну порцию ${item.name}`}
        disabled={
          locked || !item.isAvailable || !item.isActive || quantity >= 100
        }
        onClick={() => change(item, 1)}
      >
        <Plus size={16} />
      </Button>
    </div>
  ) : (
    <Button
      className="add-button"
      size="icon"
      aria-label={`Добавить ${item.name}`}
      disabled={
        locked || !item.isAvailable || !item.isActive || lines.length >= 50
      }
      onClick={() => change(item, 1)}
    >
      <Plus size={21} />
    </Button>
  );
}
export function MenuCard({
  item,
  category,
}: {
  item: MenuItem;
  category?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <article
        className={`menu-card ${!item.isAvailable ? 'unavailable' : ''}`}
      >
        <div className="menu-card-body">
          {category && <span className="card-category">{category}</span>}
          <h3>
            <button
              className="name-button"
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              <span>{item.name}</span>
              <ChevronRight size={15} aria-hidden />
            </button>
          </h3>
          {item.description && <p>{item.description}</p>}
          {!item.isAvailable && <span className="sold-out">Нет в наличии</span>}
          <div className="card-bottom">
            <strong>{money(item.price)}</strong>
            <QuantityControl item={item} />
          </div>
        </div>
        <button
          className="food-trigger"
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Подробнее: ${item.name}`}
          aria-haspopup="dialog"
        >
          <FoodImage item={item} />
        </button>
      </article>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={item.name}
        description={item.description || undefined}
      >
        <FoodImage item={item} />
        <div className="dialog-food-bottom">
          <strong>{money(item.price)}</strong>
          {!item.isAvailable && <span className="badge">Нет в наличии</span>}
          <QuantityControl item={item} />
        </div>
      </Dialog>
    </>
  );
}
