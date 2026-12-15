import type { Command, Delivery, Device } from './schemas';
import { buttonsAvailable } from './input';

export const commandLabels: Record<Command['status'], string> = {
  QUEUED: 'В очереди',
  LEASED: 'Выдана Gateway',
  DISPATCHED: 'Ожидает Arduino',
  ACKNOWLEDGED: 'Подтверждена Arduino',
  MOVING: 'Заказ движется',
  TIMED_DONE: 'Двигатель остановлен по таймеру',
  ARRIVED: 'Заказ прибыл',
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
  MOVING: 'Заказ движется',
  TIMED_DONE: 'Ожидается подтверждение прибытия',
  ARRIVED: 'Заказ прибыл',
  PICKED_UP: 'Заказ получен',
  FAILED: 'Сбой доставки',
  CANCELLED: 'Отменена',
  NEEDS_INSPECTION: 'Требуется проверка',
};
export const motionLabels: Record<Device['conveyorState'], string> = {
  DISCONNECTED: 'Нет связи с устройством',
  INITIALIZING: 'Инициализация',
  AWAITING_HOME: 'Ожидание установки заказа',
  CALIBRATING: 'Калибровка',
  READY: 'Конвейер готов',
  MOVING: 'Заказ движется',
  TIMED_DONE: 'Двигатель остановлен по таймеру',
  ARRIVED: 'На станции',
  FAULT: 'Ошибка',
  E_STOP: 'Аварийная остановка',
  NEEDS_INSPECTION: 'Требуется проверка',
};
export const movingStates = new Set([
  'QUEUED',
  'LEASED',
  'DISPATCHED',
  'ACKNOWLEDGED',
  'MOVING',
  'TIMED_DONE',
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
  if (buttonsAvailable(device) && !device.capabilities.includes('CONVEYOR'))
    return 'Пульт доступен. Двигатель заблокирован в режиме USB-only.';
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
  if (device.capabilities.includes('TIMED_CONVEYOR')) {
    if (device.conveyorState === 'TIMED_DONE')
      return 'Проверьте прибытие во вкладке «В пути». Перед новой отправкой подтвердите HOME в Gateway.';
    if (!device.homeConfirmed || device.conveyorState !== 'READY')
      return 'Установите заказ в загрузочную позицию и подтвердите HOME в Gateway.';
    if (
      !device.safeToAcceptCommands &&
      !device.paused &&
      device.mappings.length === 6
    )
      return 'Gateway ещё не подтвердил готовность к отправке.';
  }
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
