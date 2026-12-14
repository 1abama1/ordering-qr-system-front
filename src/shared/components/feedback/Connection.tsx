import { Wifi, WifiOff } from 'lucide-react';
import { useRealtime } from '../../../features/realtime/context';

export function Connection() {
  const { state, retry } = useRealtime();
  const live = state === 'live';
  const label = live
    ? 'Онлайн'
    : state === 'connecting'
      ? 'Подключаемся'
      : state === 'offline'
        ? 'Нет сети'
        : 'Обновление каждые 15 с';
  return (
    <button
      className={`connection ${live ? 'is-live' : ''}`}
      onClick={retry}
      title="Переподключиться"
      aria-label={`Подключение: ${label}. Переподключиться`}
    >
      {live ? (
        <Wifi size={14} aria-hidden />
      ) : (
        <WifiOff size={14} aria-hidden />
      )}
      <span>{label}</span>
    </button>
  );
}
