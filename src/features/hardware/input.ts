import { EventDeduplicator } from '../realtime/sync';
import type { ButtonEvent, ButtonName, Control, Device } from './schemas';

export function buttonsAvailable(device: Device | undefined) {
  return (
    !!device &&
    device.connectionStatus === 'ONLINE' &&
    device.serialConnected &&
    device.arduinoDetected &&
    device.protocolVersion === 1 &&
    /^1\.0\.\d+$/.test(device.firmwareVersion ?? '') &&
    device.buttonControllerOnline &&
    device.capabilities.includes('BUTTONS') &&
    !!device.serialEpoch
  );
}

export class InputFence {
  private seen = new EventDeduplicator();
  private epoch?: string;
  private seq = -1;

  accepts(
    event: ButtonEvent,
    control: Control,
    epoch: string,
    startedAt: number,
    now: number,
  ) {
    const received = Date.parse(event.occurredAt);
    const expiry = Date.parse(event.payload.expiresAt);
    if (
      event.deviceId !== control.deviceId ||
      event.payload.controlSessionId !== control.controlSessionId ||
      event.payload.serialEpoch !== epoch ||
      now >= expiry ||
      now >= Date.parse(control.expiresAt) ||
      received < startedAt ||
      received < now - 2000 ||
      received > now + 500
    )
      return false;
    if (this.epoch !== epoch) {
      this.epoch = epoch;
      this.seq = -1;
    }
    if (event.payload.seq <= this.seq || !this.seen.accept(event.eventId))
      return false;
    this.seq = event.payload.seq;
    return true;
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
  modal?: boolean;
  repeat?: boolean;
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
