import { expect, test, type APIResponse, type Page } from '@playwright/test';
import {
  authSchema,
  menuItemSchema,
  orderSchema,
  qrSchema,
  tableSchema,
} from '../../src/shared/api/contracts';
import {
  boardRowSchema,
  buttonEventSchema,
  commandSchema,
  deviceSchema,
  pairingSchema,
} from '../../src/features/hardware/schemas';
import { z } from '../../src/shared/config/validation';

const origin = process.env.TEST_API_URL ?? '';
const local = /^http:\/\/127\.0\.0\.1:18\d{3}$/.test(origin);
test.skip(
  process.env.REAL_HARDWARE_E2E !== '1' || !local,
  'Requires the isolated loopback backend started by test-hardware-local.ps1',
);

async function successful(response: APIResponse) {
  expect(
    response.ok(),
    response.status() + ' ' + new URL(response.url()).pathname,
  ).toBe(true);
  return response;
}
const credentials = () => ({
  username: process.env.BOOTSTRAP_ADMIN_USERNAME!,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD!,
});

async function openConveyor(page: Page) {
  await page.goto('/kitchen/conveyor');
  await page.getByLabel('Логин').fill(credentials().username);
  await page.getByLabel('Пароль', { exact: true }).fill(credentials().password);
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  await expect(
    page.getByRole('heading', { name: 'Конвейер', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Онлайн', { exact: true })).toBeVisible();
}

test('browser and simulated Gateway exchange real REST and STOMP with PostgreSQL', async ({
  page,
  context,
  request,
}) => {
  const observedButtons: unknown[] = [];
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const wire = String(payload);
      const separator = wire.indexOf('\n\n');
      if (
        separator >= 0 &&
        wire.includes('/topic/hardware/control/') &&
        wire.includes('BUTTON_INPUT')
      ) {
        observedButtons.push(
          JSON.parse(wire.slice(separator + 2).replace(/\0$/, '')),
        );
      }
    }),
  );
  const post = async (path: string, data: object, authorization?: string) =>
    successful(
      await request.post(origin + path, {
        data,
        headers: authorization ? { Authorization: authorization } : {},
      }),
    );
  const staff = authSchema.parse(
    await (await post('/api/staff/auth/login', credentials())).json(),
  );
  const staffAuth = 'Bearer ' + staff.accessToken;
  const headers = { Authorization: staffAuth };
  const pair = pairingSchema.parse(
    await (
      await post(
        '/api/hardware/pairings',
        { name: 'QA Gateway simulator' },
        staffAuth,
      )
    ).json(),
  );
  const enrolled = z
    .object({ deviceId: z.uuid(), deviceSecret: z.string() })
    .parse(
      await (
        await post('/api/device/enroll', {
          contract: 'hardware.v1',
          pairingCode: pair.pairingCode,
        })
      ).json(),
    );
  const token = z.object({ accessToken: z.string() }).parse(
    await (
      await post('/api/device/auth/token', {
        contract: 'hardware.v1',
        ...enrolled,
      })
    ).json(),
  );
  const machine = 'Bearer ' + token.accessToken;
  const deviceId = enrolled.deviceId;
  const epoch = crypto.randomUUID();
  const heartbeat = (paused: boolean, currentPosition = 1) =>
    post(
      '/api/device/heartbeat',
      {
        contract: 'hardware.v1',
        deviceId,
        sessionId: epoch,
        state: 'READY',
        paused,
        simulation: false,
        serialConnected: true,
        arduinoDetected: true,
        firmwareVersion: '1.0.0',
        protocolVersion: 1,
        safe: true,
        currentPosition,
        activeCommandId: null,
        buttonControllerOnline: true,
        faultCode: null,
        capabilities: ['CONVEYOR', 'BUTTONS'],
        supportedActions: ['MOVE_TO'],
      },
      machine,
    );
  await heartbeat(true);
  const tables = tableSchema
    .array()
    .parse(
      await (
        await successful(
          await request.get(origin + '/api/staff/tables', { headers }),
        )
      ).json(),
    )
    .filter((t) => t.isActive)
    .slice(0, 6);
  expect(tables).toHaveLength(6);
  await successful(
    await request.put(
      origin + '/api/hardware/devices/' + deviceId + '/mappings',
      {
        headers,
        data: {
          mappings: tables.map((table, index) => ({
            tableNumber: table.number,
            station: ((index + 3) % 6) + 1,
          })),
        },
      },
    ),
  );
  await heartbeat(false);
  const inventory = menuItemSchema
    .array()
    .parse(
      await (await successful(await request.get(origin + '/api/menu'))).json(),
    );
  const dish = inventory.find((item) => item.isAvailable && item.isActive)!;
  const table = tables[0];
  const qr = qrSchema.parse(
    await (
      await successful(
        await request.get(origin + '/api/staff/tables/' + table.id + '/qr', {
          headers,
        }),
      )
    ).json(),
  );
  const order = orderSchema.parse(
    await (
      await successful(
        await request.post(origin + '/api/orders', {
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          data: {
            tableNumber: table.number,
            tableToken: qr.tableToken,
            items: [{ menuItemId: dish.id, quantity: 1 }],
          },
        }),
      )
    ).json(),
  );
  await successful(
    await request.patch(origin + '/api/orders/' + order.id + '/complete', {
      headers,
    }),
  );
  const board = boardRowSchema.array().parse(
    await (
      await successful(
        await request.get(origin + '/api/hardware/deliveries/eligible', {
          headers,
        }),
      )
    ).json(),
  );
  expect(board.some((row) => row.orderId === order.id)).toBe(true);

  await openConveyor(page);
  await page.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(
    page.getByText('Пульт привязан · QA Gateway simulator'),
  ).toBeVisible();
  const config = z.object({ browserSessionId: z.uuid() }).parse(
    await (
      await successful(
        await request.get(origin + '/api/device/config', {
          headers: { Authorization: machine },
        }),
      )
    ).json(),
  );
  const other = await context.newPage();
  await openConveyor(other);
  await other.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(
    other.getByText(/Пульт привязан к другому экрану/),
  ).toBeVisible();
  await other.close();
  await page.bringToFront();
  let seq = 0;
  const press = (edge: 'PRESS' | 'RELEASE', occurredAt = Date.now()) =>
    post(
      '/api/device/buttons/events',
      {
        contract: 'hardware.v1',
        eventId: crypto.randomUUID(),
        deviceId,
        sessionId: epoch,
        seq: ++seq,
        button: 'YES',
        edge,
        occurredAt: new Date(occurredAt).toISOString(),
        expiresAt: new Date(occurredAt + 1500).toISOString(),
        browserSessionId: config.browserSessionId,
        simulation: false,
      },
      machine,
    );
  const readObservation = async () =>
    deviceSchema.parse(
      await (
        await successful(
          await request.get(origin + '/api/hardware/devices/' + deviceId, {
            headers,
          }),
        )
      ).json(),
    );
  await heartbeat(false);
  await press('PRESS');
  expect((await readObservation()).buttonAccepted).toBe(1);
  await expect.poll(() => observedButtons.length).toBe(1);
  expect(buttonEventSchema.safeParse(observedButtons[0])).toMatchObject({
    success: true,
  });
  await expect(
    page
      .getByRole('dialog')
      .getByRole('heading', { name: 'Отправить заказ #' + order.id }),
  ).toBeVisible();
  await press('RELEASE');
  await press('PRESS');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await press('RELEASE', Date.now() - 2000);
  expect(await readObservation()).toMatchObject({
    buttonAccepted: 3,
    buttonDropped: 1,
    lastButtonDropReason: 'expired',
  });
  expect(observedButtons).toHaveLength(3);

  const lease = z
    .object({
      commandId: z.uuid(),
      leaseToken: z.string(),
      targetStation: z.number(),
    })
    .parse(
      await (
        await successful(
          await request.get(
            origin + '/api/device/commands/next?waitSeconds=0',
            { headers: { Authorization: machine } },
          ),
        )
      ).json(),
    );
  expect(lease.targetStation).toBe(4);
  await post(
    '/api/device/commands/' + lease.commandId + '/ack',
    { contract: 'hardware.v1', version: 1, leaseToken: lease.leaseToken },
    machine,
  );
  const result = (kind: string) =>
    post(
      '/api/device/commands/' + lease.commandId + '/events',
      {
        contract: 'hardware.v1',
        commandId: lease.commandId,
        eventId: crypto.randomUUID(),
        version: 1,
        kind,
        occurredAt: new Date().toISOString(),
        station: 4,
      },
      machine,
    );
  await result('MOVING');
  await result('ARRIVED');
  await heartbeat(false, 4);
  await page.getByRole('button', { name: 'Прибыли', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Отметить получение' }),
  ).toBeVisible();
  const confirmed = commandSchema.parse(
    await (
      await successful(
        await request.get(
          origin + '/api/hardware/commands/' + lease.commandId,
          { headers },
        ),
      )
    ).json(),
  );
  expect(confirmed.status).toBe('ARRIVED');
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(
    page.getByRole('heading', { name: 'Вход для сотрудников' }),
  ).toBeVisible();
});
