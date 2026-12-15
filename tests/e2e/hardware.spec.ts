import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { auth, item, order } from '../fixtures';
import {
  binding,
  boardRow,
  buttonFrame,
  command,
  delivery,
  gateway,
  ids,
} from '../hardwareFixtures';
import type { ButtonEvent, Device } from '../../src/features/hardware/schemas';

async function setup(
  page: Page,
  options: {
    occupied?: boolean;
    role?: 'ADMIN' | 'KITCHEN';
    device?: Partial<Device>;
    loseFirst?: boolean;
    deferDeviceRefresh?: boolean;
    secondGateway?: boolean;
  } = {},
) {
  let routeSocket: WebSocketRoute | undefined;
  let sequence = 0;
  let browser = '';
  let current = ids.control;
  let subscription = '';
  let boundDevice = ids.device;
  let state:
    | 'READY'
    | 'QUEUED'
    | 'MOVING'
    | 'TIMED_DONE'
    | 'ARRIVED'
    | 'FAILED'
    | 'NEEDS_INSPECTION' = 'READY';
  let device = gateway(options.device);
  const posts: Record<string, unknown>[] = [];
  const orderIds = [101, 102, 103];
  const orderUpdates: number[] = [];
  const cooking = new Set<number>();
  const versions = new Map<number, number>();
  const createdTimes = new Map<number, string>();
  const link = { binds: 0, releases: 0 };
  let finishDeviceRefresh: (() => void) | undefined;
  const refresh = options.deferDeviceRefresh
    ? new Promise<void>((resolve) => {
        finishDeviceRefresh = resolve;
      })
    : undefined;
  const otherDevice = gateway({
    deviceId: ids.command,
    name: 'Запасной Gateway',
    serialEpoch: ids.browser,
  });
  function frame(destination: string, subscriptionId: string, body: unknown) {
    routeSocket?.send(
      'MESSAGE\ndestination:' +
        destination +
        '\nsubscription:' +
        subscriptionId +
        '\nmessage-id:test-' +
        sequence +
        '\ncontent-type:application/json\n\n' +
        JSON.stringify(body) +
        '\0',
    );
  }
  let statusSubscription = '';
  let ordersSubscription = '';
  await page.routeWebSocket('**/ws', (socket) => {
    routeSocket = socket;
    socket.onMessage((message) => {
      const wire = String(message);
      const header = (name: string) =>
        wire.match(new RegExp('(?:^|\\n)' + name + ':([^\\n]+)'))?.[1] ?? '';
      if (wire.startsWith('CONNECT')) {
        browser = header('browserClientInstanceId');
        socket.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
      }
      if (wire.startsWith('SUBSCRIBE')) {
        const destination = header('destination');
        const id = header('id');
        if (destination === '/topic/hardware/status') statusSubscription = id;
        if (destination === '/topic/kitchen/orders') ordersSubscription = id;
        if (destination === '/topic/hardware/control/' + current)
          subscription = id;
        if (header('receipt'))
          socket.send('RECEIPT\nreceipt-id:' + header('receipt') + '\n\n\0');
      }
    });
  });
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const path = url.pathname;
      let data: unknown;
      if (path === '/api/staff/auth/login')
        data = {
          ...auth,
          staff: { ...auth.staff, role: options.role ?? 'KITCHEN' },
        };
      else if (path === '/api/staff/auth/me')
        data = { ...auth.staff, role: options.role ?? 'KITCHEN' };
      else if (path === '/api/menu' || path === '/api/staff/menu')
        data = [item];
      else if (path === '/api/categories') data = [];
      else if (path === '/api/orders/active')
        data =
          url.searchParams.get('page') === '0'
            ? orderIds.map((id) => ({
                ...order,
                id,
                status: cooking.has(id) ? 'COOKING' : 'PENDING',
                version: versions.get(id) ?? order.version,
                createdAt: createdTimes.get(id) ?? order.createdAt,
              }))
            : [];
      else if (
        method === 'PATCH' &&
        /^\/api\/orders\/\d+\/status$/.test(path)
      ) {
        const id = Number(path.split('/')[3]);
        orderUpdates.push(id);
        cooking.add(id);
        data = { ...order, id, status: 'COOKING' };
      } else if (path === '/api/hardware/devices') {
        if (link.binds) await refresh;
        data = options.secondGateway ? [device, otherDevice] : [device];
      } else if (path === '/api/hardware/pairings' && method === 'POST') {
        data = {
          pairingId: ids.key,
          pairingCode: '0123456789abcdef01234567',
          expiresAt: new Date(Date.now() + 300000).toISOString(),
        };
      } else if (path === '/api/hardware/pairings/' + ids.key) {
        data = {
          completed: true,
          deviceId: ids.device,
          expiresAt: new Date(Date.now() + 300000).toISOString(),
        };
      } else if (path.endsWith('/diagnostics')) {
        data = { controllerStaff: null, controllerExpiresAt: null, audit: [] };
      } else if (path === '/api/hardware/commands' && method === 'GET')
        data = state === 'READY' ? [] : [command(state)];
      else if (path === '/api/hardware/commands' && method === 'POST') {
        posts.push(route.request().postDataJSON());
        if (options.loseFirst && posts.length === 1) {
          await route.abort('connectionreset');
          return;
        }
        state = 'QUEUED';
        data = command();
      } else if (path === '/api/hardware/deliveries/eligible')
        data =
          state === 'READY' || state === 'FAILED'
            ? [boardRow(state === 'FAILED' ? delivery('FAILED') : null)]
            : [];
      else if (path === '/api/hardware/deliveries/board') {
        const view = url.searchParams.get('view');
        const show =
          (view === 'ACTIVE' &&
            ['QUEUED', 'MOVING', 'TIMED_DONE', 'NEEDS_INSPECTION'].includes(
              state,
            )) ||
          (view === 'ARRIVED' && state === 'ARRIVED') ||
          (view === 'HISTORY' && state === 'FAILED');
        data = show && state !== 'READY' ? [boardRow(delivery(state))] : [];
      } else if (
        path === '/api/hardware/deliveries/' + ids.delivery + '/arrival' &&
        method === 'POST'
      ) {
        expect(state).toBe('TIMED_DONE');
        expect(route.request().postDataJSON()).toEqual({ confirmed: true });
        state = 'ARRIVED';
        data = delivery(state);
      } else if (path === '/api/hardware/deliveries')
        data = state === 'READY' ? [] : [delivery(state)];
      else if (path === '/api/hardware/control-sessions' && method === 'POST') {
        const requested = route.request().postDataJSON();
        expect(requested).toEqual({
          browserClientInstanceId: browser,
          deviceId: boundDevice,
        });
        if (options.occupied) {
          await route.fulfill({
            status: 409,
            json: { code: 'CONTROL_SESSION_BUSY' },
          });
          return;
        }
        if (link.binds++ > 0) current = crypto.randomUUID();
        data = { ...binding(browser, current), deviceId: boundDevice };
      } else if (path.endsWith('/lease'))
        data = { ...binding(browser, current), deviceId: boundDevice };
      else if (
        path.startsWith('/api/hardware/control-sessions/') &&
        method === 'DELETE'
      ) {
        link.releases++;
        await route.fulfill({ status: 204 });
        return;
      } else {
        await route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
        return;
      }
      await route.fulfill({ json: data });
    },
  );
  return {
    link,
    posts,
    orderIds,
    orderUpdates,
    versions,
    createdTimes,
    finishDeviceRefresh,
    selectOtherGateway() {
      boundDevice = otherDevice.deviceId;
    },
    refreshOrders() {
      frame('/topic/kitchen/orders', ordersSubscription, {});
    },
    event(value: ButtonEvent) {
      frame('/topic/hardware/control/' + current, subscription, value);
    },
    press(
      name: ButtonEvent['payload']['button'],
      control = current,
      edge: ButtonEvent['payload']['edge'] = 'PRESS',
    ) {
      const value = buttonFrame(name, ++sequence, control);
      value.deviceId = boundDevice;
      value.payload.serialEpoch =
        boundDevice === otherDevice.deviceId
          ? otherDevice.serialEpoch!
          : ids.epoch;
      value.payload.edge = edge;
      frame('/topic/hardware/control/' + current, subscription, value);
      return value;
    },
    update(next: typeof state, snapshot: Partial<Device> = {}) {
      state = next;
      device = gateway(snapshot);
      frame('/topic/hardware/status', statusSubscription, {
        eventId: crypto.randomUUID(),
        deviceId: ids.device,
        type: 'DEVICE_STATUS',
        occurredAt: new Date().toISOString(),
        protocolVersion: 1,
        payload: {
          state: device.conveyorState,
          updatedAt: device.updatedAt,
          activeCommandId: null,
          faultCode: device.faultCode,
          commandStatus: null,
        },
      });
      frame('/topic/hardware/status', statusSubscription, {
        eventId: crypto.randomUUID(),
        deviceId: ids.device,
        type: 'COMMAND_STATUS',
        occurredAt: new Date().toISOString(),
        protocolVersion: 1,
        payload: {
          state: null,
          updatedAt: device.updatedAt,
          activeCommandId: ids.command,
          faultCode: null,
          commandStatus: next === 'READY' ? null : next,
        },
      });
    },
    disconnect() {
      routeSocket?.close();
    },
  };
}
async function login(page: Page) {
  await page.goto('/staff/login');
  await page.getByLabel('Логин').fill('test-kitchen');
  await page.getByLabel('Пароль', { exact: true }).fill('test-only-password');
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  await expect(
    page.getByRole('heading', { name: /Заказы кухни/ }),
  ).toBeVisible();
}
async function openConveyor(page: Page) {
  await page
    .getByRole('link', { name: 'Готовы к отправке', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Конвейер', exact: true }),
  ).toBeVisible();
}
async function bind(page: Page) {
  await page.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(page.getByText('Пульт привязан · Gateway кухни')).toBeVisible();
}

test('uses physical input and explicit confirmation through one STOMP connection', async ({
  page,
}) => {
  const gw = await setup(page);
  await login(page);
  await openConveyor(page);
  await bind(page);
  gw.press('RIGHT', ids.browser);
  gw.press('YES');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Отправить заказ #42' }),
  ).toBeVisible();
  await expect(dialog).toContainText('Столик 3 · станция 4');
  gw.press('RIGHT');
  await expect(dialog).toBeVisible();
  gw.press('NO');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(dialog).toBeVisible();
  const first = gw.press('YES');
  gw.event(first);
  gw.press('YES');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => gw.posts.length).toBe(1);
  expect(gw.posts[0]).toMatchObject({
    action: 'MOVE_TO_TABLE',
    orderId: 42,
    deviceId: ids.device,
  });
  expect(gw.posts[0]).not.toHaveProperty('targetStation');
  await page.getByRole('button', { name: 'В пути', exact: true }).click();
  await expect(page.getByText('В очереди', { exact: true })).toBeVisible();
  gw.update('ARRIVED');
  await page.getByRole('button', { name: 'Прибыли', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Отметить получение' }),
  ).toBeVisible();
});
test('keeps the same command key after a lost response, blocks uncertain and unready equipment', async ({
  page,
}) => {
  const gw = await setup(page, { loseFirst: true });
  await login(page);
  await openConveyor(page);
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  const action = page.getByRole('button', { name: 'Подтвердить отправку' });
  await action.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Нет ответа сервера',
  );
  await action.click();
  await expect.poll(() => gw.posts.length).toBe(2);
  expect(gw.posts[0]).toEqual(gw.posts[1]);
  gw.update('FAILED');
  await page
    .getByRole('button', { name: 'История', exact: true })
    .first()
    .click();
  await expect(page.getByText('Сбой доставки', { exact: true })).toBeVisible();
  gw.update('NEEDS_INSPECTION', {
    needsInspection: true,
    currentPosition: null,
    safeToAcceptCommands: false,
  });
  await expect(page.getByText(/Положение конвейера неизвестно/)).toBeVisible();
  await expect(page.getByText('Позиция неизвестна')).toBeVisible();
});
test('moves kitchen selection, respects text focus, rebinds after reconnect and releases on logout', async ({
  page,
}) => {
  const gw = await setup(page);
  await login(page);
  await bind(page);
  await expect(page.getByRole('main')).toBeFocused();
  const selected = page.locator('.order-card[data-controller-selected="true"]');
  await expect(selected).toContainText('#101');
  gw.press('DOWN');
  await expect(selected).toContainText('#102');
  gw.press('UP');
  await expect(selected).toContainText('#101');
  gw.press('YES');
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Заказ #101' }),
  ).toBeVisible();
  gw.press('NO');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Стоп-лист', exact: true }).click();
  await expect(page.getByText('Пульт привязан · Gateway кухни')).toBeVisible();
  expect(gw.link.binds).toBe(1);
  await page.getByRole('textbox', { name: 'Поиск в стоп-листе' }).focus();
  await page.getByText('Диагностика пульта', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Поиск в стоп-листе' }).focus();
  gw.press('YES');
  await expect(
    page.getByText(/Фокус в поле ввода \(BTN_TEXT_INPUT_FOCUSED\)/),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Конвейер', exact: true }).click();
  expect(gw.link.binds).toBe(1);
  gw.disconnect();
  await expect.poll(() => gw.link.binds, { timeout: 12000 }).toBe(2);
  await expect(page.getByText('Пульт привязан · Gateway кухни')).toBeVisible();
  gw.press('YES', ids.control);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect.poll(() => gw.link.releases).toBeGreaterThanOrEqual(2);
  await expect(
    page.getByRole('heading', { name: 'Вход для сотрудников' }),
  ).toBeVisible();
});

test('receives the first kitchen press during a slow observation refresh and repeats only while held', async ({
  page,
}) => {
  const gw = await setup(page, {
    deferDeviceRefresh: true,
    device: {
      conveyorState: 'FAULT',
      faultCode: 'MOTOR_FAULT',
      paused: true,
      conveyorReady: false,
      safeToAcceptCommands: false,
      homeConfirmed: false,
      capabilities: ['BUTTONS'],
    },
  });
  try {
    await login(page);
    await page.getByLabel('Gateway пульта').focus();
    await expect(page.getByLabel('Gateway пульта')).toBeFocused();
    await bind(page);
    await expect(page.getByRole('main')).toBeFocused();
    const selected = page.locator(
      '.order-card[data-controller-selected="true"]',
    );
    gw.press('DOWN');
    await expect(selected).toContainText('#102');
    await expect(selected).toContainText('#103');
    gw.press('DOWN', undefined, 'RELEASE');
    gw.press('UP');
    await expect(selected).toContainText('#102');
    gw.press('UP', undefined, 'RELEASE');
    await page.getByText('Диагностика пульта', { exact: true }).click();
    await page.getByRole('button', { name: 'Проверить кнопки' }).click();
    gw.press('RIGHT');
    await expect(
      page.getByText(/Включён режим проверки \(BTN_TEST_MODE\)/),
    ).toBeVisible();
    await expect(
      page.getByText('Последняя кнопка RIGHT · нажата'),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Выйти из режима проверки' })
      .click();
    await expect(selected).toContainText('#102');
    gw.press('RIGHT');
    await expect(page.locator('[data-controller-active="true"] h2')).toHaveText(
      'Готовятся',
    );
    await expect(selected).toHaveCount(0);
    gw.press('LEFT');
    await expect(selected).toContainText('#102');
    gw.press('LEFT');
    await expect(page).toHaveURL(/\/kitchen\/stop-list$/);
    expect(gw.link.binds).toBe(1);
  } finally {
    gw.finishDeviceRefresh?.();
  }
});

test('preserves order selection across refreshes and confirms one allowed order update', async ({
  page,
}) => {
  const gw = await setup(page);
  await login(page);
  await bind(page);
  const selected = page.locator('.order-card[data-controller-selected="true"]');
  const dialog = page.getByRole('dialog');
  gw.press('DOWN');
  await expect(selected).toContainText('#102');
  gw.createdTimes.set(
    103,
    new Date(Date.parse(order.createdAt) - 60000).toISOString(),
  );
  const refreshed = page.waitForResponse((response) =>
    response.url().includes('/api/orders/active'),
  );
  gw.refreshOrders();
  await refreshed;
  await expect(page.locator('.order-card').first()).toContainText('#103');
  await expect(selected).toContainText('#102');
  gw.press('YES');
  await expect(dialog).toContainText('Заказ #102');
  gw.press('DOWN');
  await expect(dialog.locator('[data-controller-selected="true"]')).toHaveText(
    'Завершить заказ',
  );
  gw.press('RIGHT');
  await expect(dialog.locator('[data-controller-selected="true"]')).toHaveText(
    'Посмотреть детали',
  );
  gw.press('YES');
  await expect(dialog).toContainText('Состав заказа');
  gw.press('NO');
  await expect(dialog).toContainText('Выберите действие');
  gw.versions.set(102, 500);
  gw.refreshOrders();
  await expect(dialog).toContainText('Заказ изменился');
  gw.press('NO');
  await expect(dialog).toHaveCount(0);
  gw.press('YES');
  await expect(dialog).toContainText('Выберите действие');
  gw.press('YES');
  await expect(dialog).toContainText('Начать готовить');
  const confirm = gw.press('YES');
  gw.event(confirm);
  gw.press('YES', undefined, 'RELEASE');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => gw.orderUpdates).toEqual([102]);
  await expect(selected).toContainText('#101');
  gw.press('RIGHT');
  await expect(selected).toContainText('#102');
});

test('rejects stale and foreign input after switching Gateway and offers a fresh bind after reload', async ({
  page,
}) => {
  const gw = await setup(page, { secondGateway: true });
  await login(page);
  await bind(page);
  const selected = page.locator('.order-card[data-controller-selected="true"]');
  await expect(selected).toContainText('#101');
  const old = gw.press('UP');
  await page
    .getByLabel('Gateway пульта')
    .selectOption({ label: 'Запасной Gateway' });
  gw.selectOtherGateway();
  await page
    .getByRole('button', { name: 'Подключить пульт', exact: true })
    .click();
  await expect(
    page.getByText('Пульт привязан · Запасной Gateway'),
  ).toBeVisible();
  expect(gw.link.releases).toBe(1);
  await page.getByText('Диагностика пульта', { exact: true }).click();
  gw.event(old);
  await expect(
    page.getByText(/Событие для другой привязки \(BTN_WRONG_BINDING\)/),
  ).toBeVisible();
  const expired = gw.press('UP');
  expired.eventId = crypto.randomUUID();
  expired.payload.seq += 10;
  expired.payload.expiresAt = new Date(Date.now() - 1).toISOString();
  gw.event(expired);
  await expect(
    page.getByText(/Истёк срок события \(BTN_EXPIRED\)/),
  ).toBeVisible();
  await expect(selected).toContainText('#101');
  gw.press('DOWN');
  await expect(selected).toContainText('#102');

  await page.getByRole('button', { name: 'Проверить кнопки' }).click();
  await page.reload();
  await login(page);
  await expect(
    page.getByRole('button', { name: 'Подключить пульт снова' }),
  ).toBeEnabled();
  await expect(page.getByLabel('Gateway пульта')).toHaveValue(ids.command);
  await expect(
    page.getByRole('button', { name: 'Выйти из режима проверки' }),
  ).toHaveCount(0);
  expect(gw.link.binds).toBe(2);
});
test('shows occupied controller, handles mobile layout and protects admin hardware', async ({
  page,
}) => {
  await setup(page, { occupied: true });
  await page.setViewportSize({ width: 375, height: 840 });
  await login(page);
  await openConveyor(page);
  await page.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(page.getByText(/Пульт привязан к другому экрану/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: '.local/conveyor-375.png', fullPage: true });
  await page.getByRole('button', { name: 'Настройки пульта' }).click();
  const theme = page.getByRole('checkbox', { name: 'Тёмная тема кухни' });
  await expect(theme).toBeChecked();
  await theme.uncheck();
  await expect(page.locator('html')).toHaveClass(/hardware-light/);
  await expect(
    page.getByRole('heading', { name: 'Конвейер', exact: true }),
  ).toHaveCSS('color', 'rgb(32, 40, 33)');
  await page.evaluate(() => {
    history.pushState({}, '', '/admin/hardware');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(
    page.getByRole('heading', { name: 'Доступ ограничен' }),
  ).toBeVisible();
});

test('admin links to equipment, completes pairing and keeps the code out of browser storage', async ({
  page,
}) => {
  await setup(page, { role: 'ADMIN' });
  await page.goto('/admin/hardware');
  await page.getByLabel('Логин').fill('test-admin');
  await page.getByLabel('Пароль', { exact: true }).fill('test-only-password');
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  await expect(
    page.getByRole('heading', { name: 'Оборудование', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Добавить Gateway' }).click();
  await page.getByLabel('Название Gateway').fill('Кухня 2');
  await page.getByRole('button', { name: 'Получить код' }).click();
  await expect(page.getByText(/Gateway зарегистрирован/)).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, location.href]).includes(
        '0123456789abcdef01234567',
      ),
    ),
  ).toBe(false);
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Журнал устройства' }),
  ).toBeVisible();
});

test('keeps timed completion separate from arrival and pickup', async ({
  page,
}) => {
  const gw = await setup(page);
  await login(page);
  await openConveyor(page);
  await bind(page);
  gw.update('TIMED_DONE', {
    capabilities: ['BUTTONS', 'CONVEYOR', 'TIMED_CONVEYOR'],
    currentPosition: null,
    estimatedPosition: 4,
    homeConfirmed: false,
    safeToAcceptCommands: false,
    conveyorReady: false,
    conveyorState: 'TIMED_DONE',
  });
  await page.getByRole('button', { name: 'В пути', exact: true }).click();
  await expect(
    page.getByText('Ожидается подтверждение прибытия'),
  ).toBeVisible();
  await expect(page.getByText('Расчётная станция 4')).toBeVisible();
  await expect(page.getByText('Отметить получение')).toHaveCount(0);
  gw.press('YES');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('физически прибыл');
  gw.press('NO');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Подтвердить прибытие' }).click();
  await dialog.getByRole('button', { name: 'Заказ прибыл' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Прибыли', exact: true }).click();
  await expect(page.getByText('Отметить получение')).toBeVisible();
});
