import { queryOptions } from '@tanstack/react-query';
import { staffHttp, publicHttp } from '../../shared/api/http';
import { normalizeError } from '../../shared/api/errors';
import { z } from '../../shared/config/validation';
import {
  boardRowSchema,
  commandSchema,
  controlSchema,
  deliverySchema,
  deviceSchema,
  diagnosticsSchema,
  pairingSchema,
} from './schemas';

export type BoardView = 'READY' | 'ACTIVE' | 'ARRIVED' | 'HISTORY';
export type CommandRequest =
  | {
      action: 'MOVE_TO_TABLE';
      orderId: number;
      idempotencyKey: string;
      deviceId: string;
    }
  | {
      action: 'REQUEST_STOP' | 'REQUEST_STATUS';
      deviceId: string;
      idempotencyKey: string;
    };
const path = '/api/hardware';
const devicePath = (id: string) => path + '/devices/' + encodeURIComponent(id);
const commandPath = (id: string) =>
  path + '/commands/' + encodeURIComponent(id);
const controlPath = (id: string) =>
  path + '/control-sessions/' + encodeURIComponent(id);

async function read<T>(
  schema: z.ZodType<T>,
  url: string,
  signal?: AbortSignal,
  params?: object,
) {
  return schema.parse(
    (await staffHttp.get<unknown>(url, { signal, params })).data,
  );
}
async function post<T>(schema: z.ZodType<T>, url: string, body?: object) {
  return schema.parse((await staffHttp.post<unknown>(url, body)).data);
}
export const hardwareApi = {
  devices: (signal?: AbortSignal) =>
    read(z.array(deviceSchema), path + '/devices', signal),
  device: (id: string, signal?: AbortSignal) =>
    read(deviceSchema, devicePath(id), signal),
  diagnostics: (id: string, signal?: AbortSignal) =>
    read(diagnosticsSchema, devicePath(id) + '/diagnostics', signal),
  pairing: (name: string, deviceId?: string) =>
    post(pairingSchema, path + '/pairings', { name, deviceId }),
  pairingProgress: (id: string, signal?: AbortSignal) =>
    read(
      z.object({
        deviceId: z.uuid().nullable(),
        completed: z.boolean(),
        expiresAt: z.iso.datetime(),
      }),
      path + '/pairings/' + encodeURIComponent(id),
      signal,
    ),
  revoke: (id: string) => staffHttp.post(devicePath(id) + '/revoke'),
  mappings: async (
    id: string,
    mappings: { tableNumber: number; station: number }[],
  ) =>
    deviceSchema.parse(
      (await staffHttp.put<unknown>(devicePath(id) + '/mappings', { mappings }))
        .data,
    ),
  inspection: (id: string) =>
    post(deviceSchema, devicePath(id) + '/inspection', { confirmed: true }),
  bind: (deviceId: string, browserClientInstanceId: string) =>
    post(controlSchema, path + '/control-sessions', {
      deviceId,
      browserClientInstanceId,
    }),
  renew: async (id: string, signal: AbortSignal) =>
    controlSchema.parse(
      (
        await staffHttp.put<unknown>(controlPath(id) + '/lease', undefined, {
          signal,
        })
      ).data,
    ),
  release: async (id: string, accessToken: string) => {
    // Keep the departing session's credential for this best-effort request only.
    const headers = new Headers({ Authorization: 'Bearer ' + accessToken });
    const ngrok = publicHttp.defaults.headers['ngrok-skip-browser-warning'];
    if (typeof ngrok === 'string')
      headers.set('ngrok-skip-browser-warning', ngrok);
    await fetch(publicHttp.getUri({ url: controlPath(id) }), {
      method: 'DELETE',
      keepalive: true,
      cache: 'no-store',
      headers,
    });
  },
  create: (body: CommandRequest) =>
    post(commandSchema, path + '/commands', body),
  command: (id: string, signal?: AbortSignal) =>
    read(commandSchema, commandPath(id), signal),
  commands: (deviceId: string, signal?: AbortSignal) =>
    read(z.array(commandSchema), path + '/commands', signal, {
      deviceId,
      limit: 30,
    }),
  cancel: (id: string) => post(commandSchema, commandPath(id) + '/cancel'),
  board: (view: BoardView, before?: number, signal?: AbortSignal, limit = 30) =>
    read(
      z.array(boardRowSchema),
      path + '/deliveries/' + (view === 'READY' ? 'eligible' : 'board'),
      signal,
      { view: view === 'READY' ? undefined : view, before, limit },
    ),
  deliveries: (orderId: number, signal?: AbortSignal) =>
    read(z.array(deliverySchema), path + '/deliveries', signal, { orderId }),
  arrival: (id: string) =>
    post(
      deliverySchema,
      path + '/deliveries/' + encodeURIComponent(id) + '/arrival',
      { confirmed: true },
    ),
  pickup: (id: string) =>
    post(
      deliverySchema,
      path + '/deliveries/' + encodeURIComponent(id) + '/pickup',
      { confirmed: true },
    ),
};
export const hardwareKey = ['staff', 'hardware'] as const;
export const devicesOptions = queryOptions({
  queryKey: [...hardwareKey, 'devices'],
  queryFn: ({ signal }) => hardwareApi.devices(signal),
  refetchInterval: 5000,
  refetchOnWindowFocus: true,
  staleTime: 2000,
});
export const boardKey = [...hardwareKey, 'board'] as const;
export const commandsOptions = (id: string) =>
  queryOptions({
    queryKey: [...hardwareKey, 'commands', id],
    queryFn: ({ signal }) => hardwareApi.commands(id, signal),
    enabled: !!id,
    refetchInterval: 5000,
  });
const messages: Record<string, string> = {
  DEVICE_OFFLINE:
    'Gateway вне сети. Проверьте компьютер кухни и его подключение.',
  DEVICE_NOT_READY:
    'Конвейер не готов. Проверьте Arduino, начальное положение и паузу Gateway.',
  DEVICE_REVOKED: 'Устройство отозвано. Обратитесь к администратору.',
  CONTROL_SESSION_BUSY:
    'Пульт привязан к другому экрану. Освободите его в той вкладке.',
  CONTROL_SESSION_EXPIRED: 'Сессия пульта истекла. Подключите пульт снова.',
  CONVEYOR_BUSY: 'Конвейер занят. Дождитесь результата текущей команды.',
  CONVEYOR_FAULT: 'Конвейер сообщил об ошибке. Проверьте оборудование.',
  COMMAND_REQUIRES_INSPECTION:
    'Положение конвейера неизвестно. Требуется проверка оборудования.',
  HARDWARE_COMMAND_CONFLICT:
    'Команда конфликтует с уже созданной. Обновите очередь.',
  DELIVERY_NOT_ALLOWED:
    'Отправка недоступна. Проверьте статус заказа и настройку столика.',
  INVALID_DEVICE_PROTOCOL: 'Прошивка или протокол устройства несовместимы.',
  NETWORK_ERROR: 'Нет ответа сервера. Проверьте подключение и обновите список.',
  INVALID_RESPONSE: 'Ответ оборудования не соответствует контракту сервера.',
  UNAUTHORIZED: 'Сессия завершилась. Войдите снова.',
  FORBIDDEN: 'Недостаточно прав для этого действия.',
};
export function hardwareError(error: unknown) {
  const problem = normalizeError(error).problem;
  return (
    messages[problem.code] ??
    (problem.status === 404
      ? 'Этот раздел недоступен на подключённой версии сервера.'
      : 'Не удалось выполнить запрос оборудования.')
  );
}
