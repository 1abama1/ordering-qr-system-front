import type {
  BoardRow,
  ButtonEvent,
  Command,
  Control,
  Delivery,
  Device,
} from '../src/features/hardware/schemas';
export const ids = {
  device: 'f2d43f43-c83a-4f6f-a422-253209984aba',
  epoch: '37b3b7bb-918c-4e54-8237-f38421947901',
  control: 'bf8ef7bd-e842-477c-9841-4ebe67734925',
  browser: '63b9c0a4-658e-4fa9-8f13-8ad908b28900',
  command: '9644afac-2636-417d-8210-5e399ba683eb',
  delivery: '783ec74c-9b3a-4417-b493-a5a814a31256',
  key: '7af516a5-8d47-4837-a5b9-b42bf565e269',
};
const time = () => new Date().toISOString();
export function gateway(overrides: Partial<Device> = {}): Device {
  return {
    deviceId: ids.device,
    name: 'Gateway кухни',
    connectionStatus: 'ONLINE',
    lastSeenAt: time(),
    serialEpoch: ids.epoch,
    connectionGeneration: 1,
    conveyorState: 'READY',
    serialConnected: true,
    arduinoDetected: true,
    firmwareVersion: '1.0.0',
    protocolVersion: 1,
    firmwareCompatible: true,
    conveyorReady: true,
    safeToAcceptCommands: true,
    currentPosition: 1,
    activeCommandId: null,
    buttonControllerOnline: true,
    paused: false,
    faultCode: null,
    capabilities: ['BUTTONS', 'CONVEYOR'],
    supportedActions: ['MOVE_TO'],
    needsInspection: false,
    revoked: false,
    credentialVersion: 1,
    buttonAccepted: 0,
    buttonDropped: 0,
    updatedAt: time(),
    mappings: [1, 2, 3, 4, 5, 6].map((station) => ({
      station,
      tableNumber: station === 4 ? 3 : station === 3 ? 4 : station,
    })),
    ...overrides,
  };
}
export function binding(
  browser = ids.browser,
  control = ids.control,
  expiresAt = new Date(Date.now() + 30000).toISOString(),
): Control {
  return {
    controlSessionId: control,
    deviceId: ids.device,
    staffUserId: 1,
    browserClientInstanceId: browser,
    boundWebSocketSessionId: 'test-transport',
    createdAt: time(),
    lastRenewedAt: time(),
    expiresAt,
  };
}
export function buttonFrame(
  button: ButtonEvent['payload']['button'],
  seq: number,
  control = ids.control,
  edge: ButtonEvent['payload']['edge'] = 'PRESS',
): ButtonEvent {
  return {
    eventId: crypto.randomUUID(),
    deviceId: ids.device,
    protocolVersion: 1,
    occurredAt: time(),
    type: 'BUTTON_INPUT',
    payload: {
      controlSessionId: control,
      serialEpoch: ids.epoch,
      seq,
      button,
      edge,
      expiresAt: new Date(Date.now() + 1500).toISOString(),
    },
  };
}
export function command(status: Command['status'] = 'QUEUED'): Command {
  return {
    commandId: ids.command,
    deviceId: ids.device,
    orderId: 42,
    action: 'MOVE_TO_TABLE',
    targetStation: 4,
    status,
    idempotencyKey: ids.key,
    createdAt: time(),
    issuedAt: null,
    expiresAt: time(),
    attempt: 0,
    fencingVersion: 0,
    serialAckAt: null,
    startedAt: null,
    finishedAt: null,
    errorCode: null,
    errorMessage: null,
    inspectionResolvedAt: null,
    version: 0,
  };
}
export function delivery(state: Delivery['state']): Delivery {
  return {
    deliveryId: ids.delivery,
    orderId: 42,
    deviceId: ids.device,
    commandId: ids.command,
    attempt: 1,
    state,
    createdAt: time(),
    updatedAt: time(),
    arrivedAt: state === 'ARRIVED' ? time() : null,
    pickedUpAt: null,
    inspectionResolvedAt: null,
  };
}
export function boardRow(value: Delivery | null = null): BoardRow {
  return { orderId: 42, tableNumber: 3, completedAt: time(), delivery: value };
}
