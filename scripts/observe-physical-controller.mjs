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
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      for (const frame of String(payload).split('\0')) {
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
        } catch {
          // An incomplete or non-JSON STOMP frame does not count as observed input.
        }
      }
    });
  });
  await page.goto('http://127.0.0.1:5173/kitchen/conveyor');
  await page.getByLabel('Логин').fill(credentials.BOOTSTRAP_ADMIN_USERNAME);
  await page
    .getByLabel('Пароль', { exact: true })
    .fill(credentials.BOOTSTRAP_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  const board = page.getByRole('heading', { name: 'Конвейер', exact: true });
  await expect(board).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByText('Пульт доступен. Двигатель заблокирован в режиме USB-only.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Подключить пульт' }).click();
  await expect(page.getByText(/^Пульт привязан/)).toBeVisible();
  // The next Gateway configuration refresh delivers the bound browser ID.
  await delay(6000);
  console.log(`Bound. Press and release ${buttons.join(', ')}.`);
  const expected = buttons.length * edges.length;
  try {
    await expect.poll(() => observed.size, { timeout: 180_000 }).toBe(expected);
  } finally {
    const missing = buttons
      .flatMap((button) => edges.map((edge) => `${button} ${edge}`))
      .filter((event) => !observed.has(event));
    console.log(
      `Observed ${observed.size}/${expected} STOMP edges. Missing: ${missing.join(', ') || 'none'}`,
    );
    if (await board.isVisible()) {
      console.log(await page.getByText(/^Последняя кнопка/).innerText());
      await page.getByRole('button', { name: 'Отключить пульт' }).click();
    }
  }
} finally {
  await browser.close();
}
