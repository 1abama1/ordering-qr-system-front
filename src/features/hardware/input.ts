import { EventDeduplicator } from '../realtime/sync';
import type { ButtonEvent, ButtonName, Control, Device } from './schemas';

export function buttonsAvailable(device: Device | undefined) {
  return !buttonUnavailableReason(device);
}

export function buttonUnavailableReason(device: Device | undefined) {
  if (!device) return 'Выберите Gateway, зарегистрированный на этом сервере.';
  if (device.connectionStatus === 'REVOKED')
    return 'Регистрация Gateway отозвана.';
  if (device.connectionStatus !== 'ONLINE')
    return 'Gateway вне сети. Проверьте адрес Backend и статус связи в Gateway.';
  if (!device.serialConnected) return 'Serial не подключён.';
  if (!device.arduinoDetected) return 'Arduino не обнаружена.';
  if (
    device.protocolVersion !== 1 ||
    !/^1\.0\.\d+$/.test(device.firmwareVersion ?? '')
  )
    return 'Версия прошивки или протокола пульта несовместима.';
  if (
    !device.buttonControllerOnline ||
    !device.capabilities.includes('BUTTONS') ||
    !device.serialEpoch
  )
    return 'Gateway пока не подтвердил готовность кнопок Arduino.';
}

export type DropReason =
  | 'BTN_SCHEMA_REJECTED'
  | 'BTN_NO_CONTROL_SESSION'
  | 'BTN_SUBSCRIPTION_NOT_READY'
  | 'BTN_AUTH_CHANGED'
  | 'BTN_DEVICE_NOT_AVAILABLE'
  | 'BTN_WRONG_BINDING'
  | 'BTN_EPOCH_MISMATCH'
  | 'BTN_SESSION_EXPIRED'
  | 'BTN_EXPIRED'
  | 'BTN_BEFORE_SESSION'
  | 'BTN_TIMESTAMP_OUT_OF_RANGE'
  | 'BTN_DUPLICATE'
  | 'BTN_HIDDEN'
  | 'BTN_TEST_MODE'
  | 'BTN_TEXT_INPUT_FOCUSED'
  | 'BTN_MODAL_MISMATCH'
  | 'BTN_NO_HANDLER';

export interface InputDiagnostics {
  received: number;
  handled: number;
  dropped: number;
  receivedAt?: number;
  lastDrop?: DropReason;
  lastResult?: DropReason | 'BTN_HANDLER_DISPATCHED' | 'BTN_RELEASE';
}

export class InputFence {
  private seen = new EventDeduplicator();
  private epoch?: string;
  private seq = -1;

  reject(
    event: ButtonEvent,
    control: Control,
    epoch: string,
    now: number,
  ): DropReason | undefined {
    const occurred = Date.parse(event.occurredAt);
    const expiry = Date.parse(event.payload.expiresAt);
    if (
      event.deviceId !== control.deviceId ||
      event.payload.controlSessionId !== control.controlSessionId
    )
      return 'BTN_WRONG_BINDING';
    if (event.payload.serialEpoch !== epoch) return 'BTN_EPOCH_MISMATCH';
    if (now >= Date.parse(control.expiresAt)) return 'BTN_SESSION_EXPIRED';
    if (now >= expiry || expiry <= occurred) return 'BTN_EXPIRED';
    // The event envelope and lease creation use the same backend clock. The
    // browser's STOMP receipt gates delivery separately, regardless of RTT.
    if (occurred < Date.parse(control.createdAt)) return 'BTN_BEFORE_SESSION';
    if (occurred < now - 2000 || occurred > now + 500)
      return 'BTN_TIMESTAMP_OUT_OF_RANGE';
    if (this.epoch !== epoch) {
      this.epoch = epoch;
      this.seq = -1;
    }
    if (event.payload.seq <= this.seq || !this.seen.accept(event.eventId))
      return 'BTN_DUPLICATE';
    this.seq = event.payload.seq;
  }
}

export function isTextEntry(element: Element | null) {
  return !!element?.closest(
    'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])',
  );
}

export interface InputContext {
  key: string;
  label: string;
  hints: Record<ButtonName, string>;
  modal?: string;
  repeat?: boolean;
  selectedOrder?: number;
  handle(button: ButtonName): void;
}

export const listHints: InputContext['hints'] = {
  UP: 'Предыдущий',
  DOWN: 'Следующий',
  LEFT: 'Назад',
  RIGHT: 'Следующий раздел',
  YES: 'Открыть',
  NO: 'Назад',
};
export const confirmHints: InputContext['hints'] = {
  UP: '—',
  DOWN: '—',
  LEFT: '—',
  RIGHT: '—',
  YES: 'Подтвердить',
  NO: 'Отмена',
};
