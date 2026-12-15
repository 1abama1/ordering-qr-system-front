import { z } from '../../shared/config/validation';

const uuid = z.uuid();
const time = z.iso.datetime();
const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const station = z.number().int().min(1).max(6);
export const conveyorState = z.enum([
  'DISCONNECTED',
  'INITIALIZING',
  'AWAITING_HOME',
  'CALIBRATING',
  'READY',
  'MOVING',
  'TIMED_DONE',
  'ARRIVED',
  'FAULT',
  'E_STOP',
  'NEEDS_INSPECTION',
]);
export const commandState = z.enum([
  'QUEUED',
  'LEASED',
  'DISPATCHED',
  'ACKNOWLEDGED',
  'MOVING',
  'TIMED_DONE',
  'ARRIVED',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
  'NEEDS_INSPECTION',
]);
export const deliveryState = z.enum([
  'QUEUED',
  'DISPATCHED',
  'MOVING',
  'TIMED_DONE',
  'ARRIVED',
  'PICKED_UP',
  'FAILED',
  'CANCELLED',
  'NEEDS_INSPECTION',
]);
export const action = z.enum([
  'MOVE_TO_TABLE',
  'REQUEST_STOP',
  'REQUEST_STATUS',
]);
export const mapping = z.object({ tableNumber: id, station });
export const deviceSchema = z.object({
  deviceId: uuid,
  name: z.string(),
  connectionStatus: z.enum(['OFFLINE', 'ONLINE', 'STALE', 'REVOKED']),
  lastSeenAt: time.nullable(),
  serialEpoch: uuid.nullable(),
  connectionGeneration: count,
  conveyorState,
  serialConnected: z.boolean(),
  arduinoDetected: z.boolean(),
  firmwareVersion: z.string().nullable(),
  protocolVersion: id.nullable(),
  firmwareCompatible: z.boolean(),
  conveyorReady: z.boolean(),
  safeToAcceptCommands: z.boolean(),
  currentPosition: station.nullable(),
  estimatedPosition: station.nullable().optional(),
  homeConfirmed: z.boolean().optional(),
  activeCommandId: uuid.nullable(),
  buttonControllerOnline: z.boolean(),
  paused: z.boolean(),
  faultCode: z.string().nullable(),
  capabilities: z.array(z.string()),
  supportedActions: z.array(z.string()),
  needsInspection: z.boolean(),
  revoked: z.boolean(),
  credentialVersion: id,
  mappings: z.array(mapping),
  buttonAccepted: count,
  buttonDropped: count,
  lastButtonDropReason: z.string().nullable().optional(),
  updatedAt: time,
});
export const controlSchema = z.object({
  controlSessionId: uuid,
  deviceId: uuid,
  staffUserId: id,
  browserClientInstanceId: uuid,
  boundWebSocketSessionId: z.string().min(1),
  expiresAt: time,
  createdAt: time,
  lastRenewedAt: time,
});
export const pairingSchema = z.object({
  pairingId: uuid,
  pairingCode: z.string().regex(/^[a-f0-9]{24}$/),
  expiresAt: time,
});
export const commandSchema = z.object({
  commandId: uuid,
  deviceId: uuid,
  orderId: id.nullable(),
  action,
  targetStation: station.nullable(),
  status: commandState,
  idempotencyKey: uuid,
  createdAt: time,
  issuedAt: time.nullable(),
  expiresAt: time,
  attempt: count,
  fencingVersion: count,
  serialAckAt: time.nullable(),
  startedAt: time.nullable(),
  finishedAt: time.nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  inspectionResolvedAt: time.nullable(),
  version: count,
});
export const deliverySchema = z.object({
  deliveryId: uuid,
  orderId: id,
  deviceId: uuid,
  commandId: uuid,
  attempt: id,
  state: deliveryState,
  createdAt: time,
  updatedAt: time,
  arrivedAt: time.nullable(),
  pickedUpAt: time.nullable(),
  inspectionResolvedAt: time.nullable(),
});
export const boardRowSchema = z.object({
  orderId: id,
  tableNumber: id,
  completedAt: time,
  delivery: deliverySchema.nullable(),
});
export const diagnosticsSchema = z.object({
  controllerStaff: z.string().nullable(),
  controllerExpiresAt: time.nullable(),
  audit: z.array(
    z.object({
      id,
      occurredAt: time,
      actorType: z.string(),
      actorId: z.string(),
      action: z.string(),
      commandId: uuid.nullable(),
      detail: z.string(),
    }),
  ),
});
const envelope = z.object({
  eventId: uuid,
  deviceId: uuid,
  occurredAt: time,
  protocolVersion: z.literal(1),
});
export const button = z.enum(['UP', 'DOWN', 'LEFT', 'RIGHT', 'YES', 'NO']);
export const buttonEventSchema = envelope.extend({
  type: z.literal('BUTTON_INPUT'),
  payload: z.object({
    controlSessionId: uuid,
    serialEpoch: uuid,
    seq: count.max(4294967295),
    button,
    edge: z.enum(['PRESS', 'RELEASE']),
    expiresAt: time,
  }),
});
export const statusEventSchema = envelope.extend({
  type: z.enum(['DEVICE_STATUS', 'COMMAND_STATUS']),
  payload: z.object({
    state: conveyorState.nullable(),
    updatedAt: time,
    activeCommandId: uuid.nullable(),
    faultCode: z.string().nullable(),
    commandStatus: commandState.nullable(),
  }),
});
export function parseFrame<T>(
  schema: z.ZodType<T>,
  body: string,
): T | undefined {
  if (body.length > 16384) return undefined;
  try {
    const result = schema.safeParse(JSON.parse(body));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export type Device = z.infer<typeof deviceSchema>;
export type Control = z.infer<typeof controlSchema>;
export type Command = z.infer<typeof commandSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
export type BoardRow = z.infer<typeof boardRowSchema>;
export type ButtonName = z.infer<typeof button>;
export type ButtonEvent = z.infer<typeof buttonEventSchema>;
export type Pairing = z.infer<typeof pairingSchema>;
