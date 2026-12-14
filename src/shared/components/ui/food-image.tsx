import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { MenuItem } from '../../api/contracts';

export function FoodImage({ item }: { item: MenuItem }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const safeUrl =
    item.imageUrl && /^https?:\/\//.test(item.imageUrl) ? item.imageUrl : null;
  return safeUrl && failedUrl !== safeUrl ? (
    <img
      className="food-image"
      src={safeUrl}
      alt={item.name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(safeUrl)}
    />
  ) : (
    <div className="food-placeholder" role="img" aria-label="Нет фотографии">
      <ImageOff size={23} strokeWidth={1.5} aria-hidden />
    </div>
  );
}
