import type { Command, Delivery, Device } from './schemas';

export const commandLabels: Record<Command['status'], string> = {
  QUEUED: 'В очереди',
  LEASED: 'Выдана Gateway',
  DISPATCHED: 'Ожидает Arduino',
  ACKNOWLEDGED: 'Подтверждена Arduino',
  MOVING: 'В движении',
  ARRIVED: 'Прибыл',
  SUCCEEDED: 'Выполнена',
  FAILED: 'Сбой',
  CANCELLED: 'Отменена',
  EXPIRED: 'Срок истёк',
  NEEDS_INSPECTION: 'Требуется проверка',
};
export const deliveryLabels: Record<
  Delivery['state'] | 'NOT_REQUESTED',
  string
> = {
  NOT_REQUESTED: 'Ожидает отправки',
  QUEUED: 'В очереди',
  DISPATCHED: 'Команда передана',
  MOVING: 'В пути',
  ARRIVED: 'Прибыл',
  PICKED_UP: 'Получен',
  FAILED: 'Сбой доставки',
  CANCELLED: 'Отменена',
  NEEDS_INSPECTION: 'Требуется проверка',
};
export const motionLabels: Record<Device['conveyorState'], string> = {
  DISCONNECTED: 'Нет связи с устройством',
  INITIALIZING: 'Инициализация',
  READY: 'Готов',
  MOVING: 'В движении',
  ARRIVED: 'На станции',
  FAULT: 'Ошибка',
  E_STOP: 'Аппаратный стоп',
  NEEDS_INSPECTION: 'Требуется проверка',
};
export const movingStates = new Set([
  'QUEUED',
  'LEASED',
  'DISPATCHED',
  'ACKNOWLEDGED',
  'MOVING',
]);
export function deviceBlock(
  device: Device | undefined,
  fresh: boolean,
): string | undefined {
  if (!fresh)
    return 'Нет актуального ответа сервера. Обновите состояние оборудования.';
  if (!device) return 'Выберите Gateway.';
  if (device.revoked) return 'Gateway отозван. Нужна повторная регистрация.';
  if (device.connectionStatus !== 'ONLINE')
    return 'Gateway вне сети. Проверьте компьютер кухни.';
  if (device.needsInspection || device.conveyorState === 'NEEDS_INSPECTION')
    return 'Положение конвейера неизвестно. Требуется проверка оборудования.';
  if (!device.serialConnected || !device.arduinoDetected)
    return 'Arduino не найдена. Проверьте кабель и COM-порт в Gateway.';
  if (!device.firmwareCompatible)
    return 'Прошивка несовместима. Проверьте версию в Gateway.';
  if (device.faultCode || ['FAULT', 'E_STOP'].includes(device.conveyorState))
    return 'Конвейер сообщил об ошибке. Проверьте оборудование.';
  if (device.conveyorState === 'MOVING' || device.activeCommandId)
    return 'Конвейер выполняет команду.';
  if (device.paused) return 'Приём команд приостановлен в Gateway.';
  if (device.mappings.length !== 6)
    return 'Администратор должен назначить все шесть станций.';
  if (!device.safeToAcceptCommands)
    return 'Датчики ещё не подтвердили готовность конвейера.';
  return undefined;
}
export const clockLabel = (instant: string | null | undefined) =>
  instant
    ? new Intl.DateTimeFormat('ru', {
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(new Date(instant))
    : '—';
