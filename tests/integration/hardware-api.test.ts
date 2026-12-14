import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { hardwareApi } from '../../src/features/hardware/api';
import { useAuth } from '../../src/features/auth/store';
import { auth } from '../fixtures';
import {
  binding,
  boardRow,
  command,
  delivery,
  gateway,
  ids,
} from '../hardwareFixtures';

const server = setupServer();
const host = 'http://localhost:3000/api/hardware';
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
beforeEach(() => useAuth.getState().setSession(auth));
afterEach(() => {
  server.resetHandlers();
  useAuth.getState().logout();
});
it('requests eligible delivery from the server and validates its DTO', async () => {
  server.use(
    http.get('*/api/hardware/deliveries/eligible', ({ request }) => {
      expect(request.headers.get('authorization')).toBe(
        'Bearer ' + auth.accessToken,
      );
      expect(new URL(request.url).searchParams.get('before')).toBe('100');
      return HttpResponse.json([boardRow()]);
    }),
  );
  expect(await hardwareApi.board('READY', 100)).toMatchObject([
    { orderId: 42, tableNumber: 3, delivery: null },
  ]);
  server.use(
    http.get('*/api/hardware/deliveries/eligible', () =>
      HttpResponse.json([{ orderId: 42 }]),
    ),
  );
  await expect(hardwareApi.board('READY')).rejects.toThrow();
});
it('posts browser identity and the same idempotency key without a client-supplied station', async () => {
  const bodies: unknown[] = [];
  server.use(
    http.post('*/api/hardware/control-sessions', async ({ request }) => {
      expect(await request.json()).toEqual({
        deviceId: ids.device,
        browserClientInstanceId: ids.browser,
      });
      return HttpResponse.json(binding());
    }),
    http.post('*/api/hardware/commands', async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json(command(), { status: 201 });
    }),
    http.get('*/api/hardware/devices', () => HttpResponse.json([gateway()])),
  );
  expect(await hardwareApi.bind(ids.device, ids.browser)).toMatchObject({
    controlSessionId: ids.control,
  });
  const body = {
    action: 'MOVE_TO_TABLE',
    deviceId: ids.device,
    orderId: 42,
    idempotencyKey: ids.key,
  } as const;
  await hardwareApi.create(body);
  await hardwareApi.create(body);
  expect(bodies).toEqual([body, body]);
  expect(await hardwareApi.devices()).toHaveLength(1);
});
it('logs out on 401 and does not interpret inaccessible data as empty', async () => {
  server.use(
    http.get(host + '/devices', () =>
      HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 }),
    ),
    http.get('*/api/hardware/devices', () =>
      HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 }),
    ),
  );
  await expect(hardwareApi.devices()).rejects.toMatchObject({
    problem: { status: 401 },
  });
  expect(useAuth.getState().session).toBeNull();
});

it('keeps timed completion on the active board until explicit arrival', async () => {
  server.use(
    http.get('*/api/hardware/deliveries/board', () =>
      HttpResponse.json([boardRow(delivery('TIMED_DONE'))]),
    ),
    http.post(
      '*/api/hardware/deliveries/:id/arrival',
      async ({ request, params }) => {
        expect(params.id).toBe(ids.delivery);
        expect(await request.json()).toEqual({ confirmed: true });
        return HttpResponse.json(delivery('ARRIVED'));
      },
    ),
  );
  const [row] = await hardwareApi.board('ACTIVE');
  expect(row.delivery).toMatchObject({ state: 'TIMED_DONE', arrivedAt: null });
  expect((await hardwareApi.arrival(ids.delivery)).state).toBe('ARRIVED');
});
