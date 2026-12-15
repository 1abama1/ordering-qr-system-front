import console from 'node:console';
import { readFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { URL } from 'node:url';
import { chromium, expect } from '@playwright/test';

const config = await readFile(
  new URL('../../.local/dastor-dev.env', import.meta.url),
  'utf8',
);
const credentials = Object.fromEntries(
  [...config.matchAll(/^(BOOTSTRAP_ADMIN_[A-Z]+)=(.*)$/gm)].map(
    ([, name, value]) => [name, value.trim()],
  ),
);
const allButtons = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'YES', 'NO'];
const requested = [
  ...new Set(argv.slice(2).map((value) => value.toUpperCase())),
];
const buttons = requested.length ? requested : allButtons;
if (buttons.some((button) => !allButtons.includes(button))) {
  throw new Error(`Choose buttons from ${allButtons.join(', ')}`);
}
const edges = ['PRESS', 'RELEASE'];
const observed = new Set();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const snapshots = [];
  let hardwareMessagesSent = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/hardware/commands'
    )
      hardwareMessagesSent++;
  });
  page.on('websocket', (socket) => {
    let controlReceipt;
    socket.on('framesent', ({ payload }) => {
      const frame = String(payload);
      if (frame.startsWith('CONNECT\n'))
        console.log('STOMP CONNECT (staff tab)');
      if (
        frame.startsWith('SUBSCRIBE\n') &&
        frame.includes('/topic/hardware/control/')
      ) {
        controlReceipt = frame.match(/(?:^|\n)receipt:([^\n]+)/)?.[1];
        console.log('STOMP SUBSCRIBE (control topic)');
      }
      if (frame.startsWith('UNSUBSCRIBE\n')) console.log('STOMP UNSUBSCRIBE');
    });
    socket.on('framereceived', ({ payload }) => {
      for (const frame of String(payload).split('\0')) {
        if (frame.startsWith('CONNECTED\n')) console.log('STOMP CONNECTED');
        if (
          controlReceipt &&
          frame.includes('receipt-id:' + controlReceipt + '\n')
        )
          console.log('STOMP RECEIPT (control topic)');
        const boundary = frame.indexOf('\n\n');
        if (boundary < 0 || !frame.includes('/topic/hardware/control/'))
          continue;
        try {
          const { type, payload: input } = JSON.parse(
            frame.slice(boundary + 2),
          );
          if (
            type !== 'BUTTON_INPUT' ||
            !buttons.includes(input.button) ||
            !edges.includes(input.edge)
          )
            continue;
          observed.add(`${input.button} ${input.edge}`);
          console.log(`STOMP ${input.button} ${input.edge} seq=${input.seq}`);
          if (input.edge === 'PRESS')
            snapshots.push(
              delay(150).then(async () => {
                const result = await page.evaluate(() => {
                  const { document, location } = globalThis;
                  return {
                    route: location.pathname,
                    lane: document.querySelector(
                      '[data-controller-active="true"] h2',
                    )?.textContent,
                    selected: document.querySelector(
                      '.order-card[data-controller-selected="true"] .order-number',
                    )?.textContent,
                    dialog: document.querySelector(
                      '[role="dialog"][data-state="open"] h2',
                    )?.textContent,
                  };
                });
                console.log(
                  `UI ${input.button} seq=${input.seq} ${JSON.stringify(result)}`,
                );
              }),
            );
        } catch {
          // An incomplete or non-JSON STOMP frame does not count as observed input.
        }
      }
    });
  });
  await page.goto('http://127.0.0.1:5173/kitchen');
  await page.getByLabel('Логин').fill(credentials.BOOTSTRAP_ADMIN_USERNAME);
  await page
    .getByLabel('Пароль', { exact: true })
    .fill(credentials.BOOTSTRAP_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  const board = page.getByRole('heading', {
    name: 'Заказы кухни',
    exact: true,
  });
  await expect(board).toBeVisible({ timeout: 20_000 });
  const clockStart = Date.now();
  const browserUtc = await page.evaluate(() => Date.now());
  const clockEnd = Date.now();
  console.log(
    `Browser/Windows clock offset between ${browserUtc - clockEnd} and ${browserUtc - clockStart} ms`,
  );
  await expect(page.getByLabel('Gateway пульта')).toBeVisible();
  await page.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(page.getByText(/^Пульт привязан/)).toBeVisible();
  // The next Gateway configuration refresh delivers the bound browser ID.
  await delay(6000);
  console.log(`Bound. Press and release ${buttons.join(', ')}.`);
  const expected = buttons.length * edges.length;
  try {
    await expect.poll(() => observed.size, { timeout: 180_000 }).toBe(expected);
  } finally {
    await Promise.all(snapshots);
    const missing = buttons
      .flatMap((button) => edges.map((edge) => `${button} ${edge}`))
      .filter((event) => !observed.has(event));
    console.log(
      `Observed ${observed.size}/${expected} STOMP edges. Missing: ${missing.join(', ') || 'none'}`,
    );
    if (
      await page.getByRole('region', { name: 'Физический пульт' }).isVisible()
    ) {
      console.log(await page.getByText(/^Последняя кнопка/).innerText());
      await page.getByText('Диагностика пульта', { exact: true }).click();
      await delay(5500); // Let the next device poll collect the backend counters.
      console.log(
        await page.locator('.hw-controller-diagnostics dl').innerText(),
      );
      console.log('Hardware command POST requests:', hardwareMessagesSent);
      await page.getByRole('button', { name: 'Отключить пульт' }).click();
    }
  }
} finally {
  await browser.close();
}
