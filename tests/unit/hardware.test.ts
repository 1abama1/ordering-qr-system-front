import { expect, it } from 'vitest';
import { binding, buttonFrame, gateway, ids } from '../hardwareFixtures';
import {
  buttonsAvailable,
  InputFence,
} from '../../src/features/hardware/input';
import {
  intent,
  move,
  reconcile,
} from '../../src/features/hardware/navigation';
import { deviceBlock } from '../../src/features/hardware/presentation';
import {
  buttonEventSchema,
  parseFrame,
} from '../../src/features/hardware/schemas';

it('navigates on stable identity and uses the next neighbour if the selected order disappears', () => {
  const start = reconcile(['101', '102', '103']);
  const down = move(['101', '102', '103'], start, 1);
  expect(down).toEqual({ id: '102', index: 1 });
  expect(move(['101', '102', '103'], down, -1)?.id).toBe('101');
  expect(reconcile(['104', '101', '102', '103'], down)).toEqual({
    id: '102',
    index: 2,
  });
  expect(reconcile(['101', '103'], down)?.id).toBe('103');
  expect(move(['101'], start, -1)).toEqual(start);
});
it('assigns all six buttons by context and ignores directions during confirmation', () => {
  expect(
    ['UP', 'DOWN', 'LEFT', 'RIGHT', 'YES', 'NO'].map((b) =>
      intent('list', b as Parameters<typeof intent>[1]),
    ),
  ).toEqual(['previous', 'next', 'back', 'forward', 'select', 'back']);
  expect(intent('actions', 'LEFT')).toBe('previous');
  expect(intent('actions', 'RIGHT')).toBe('next');
  expect(intent('confirmation', 'YES')).toBe('confirm');
  expect(intent('confirmation', 'NO')).toBe('back');
  expect(intent('confirmation', 'RIGHT')).toBe('ignore');
});
it('rejects wrong protocol, foreign binding, expired lease, old sequence and stale epochs', () => {
  const event = buttonFrame('YES', 2);
  const fence = new InputFence();
  const control = binding();
  const now = Date.now();
  const accept = (
    frame = event,
    lease = control,
    epoch = ids.epoch,
    start = now - 1000,
    at = now,
  ) => fence.accepts(frame, lease, epoch, start, at);
  expect(
    parseFrame(
      buttonEventSchema,
      JSON.stringify({ ...event, protocolVersion: 2 }),
    ),
  ).toBeUndefined();
  expect(parseFrame(buttonEventSchema, '{')).toBeUndefined();
  expect(
    accept({
      ...event,
      payload: { ...event.payload, controlSessionId: ids.browser },
    }),
  ).toBe(false);
  expect(
    accept(event, { ...control, expiresAt: new Date(now - 1).toISOString() }),
  ).toBe(false);
  expect(accept(event, control, ids.browser)).toBe(false);
  expect(accept(event, control, ids.epoch, now + 2)).toBe(false);
  expect(accept(event, control, ids.epoch, now - 1000, now + 2000)).toBe(false);
  expect(accept()).toBe(true);
  expect(accept()).toBe(false);
  expect(accept(buttonFrame('YES', 1))).toBe(false);
  expect(accept(buttonFrame('YES', 3, ids.control, 'RELEASE'))).toBe(true);
});
it('uses separate backend and local observations for offline, firmware, serial and fault handling', () => {
  expect(deviceBlock(gateway(), true)).toBeUndefined();
  expect(deviceBlock(gateway(), false)).toMatch(/сервер/);
  expect(deviceBlock(gateway({ connectionStatus: 'STALE' }), true)).toMatch(
    /вне сети/,
  );
  expect(deviceBlock(gateway({ serialConnected: false }), true)).toMatch(
    /Arduino/,
  );
  expect(deviceBlock(gateway({ firmwareCompatible: false }), true)).toMatch(
    /Прошивка/,
  );
  expect(deviceBlock(gateway({ conveyorState: 'FAULT' }), true)).toMatch(
    /ошибке/,
  );
  expect(deviceBlock(gateway({ needsInspection: true }), true)).toMatch(
    /проверка/,
  );
  expect(buttonsAvailable(gateway({ buttonControllerOnline: false }))).toBe(
    false,
  );
});

it('requires HOME in timed mode and never presents an estimate as a confirmed station', () => {
  const timed = gateway({
    capabilities: ['BUTTONS', 'CONVEYOR', 'TIMED_CONVEYOR'],
    currentPosition: null,
    homeConfirmed: true,
  });
  expect(deviceBlock(timed, true)).toBeUndefined();
  expect(deviceBlock({ ...timed, homeConfirmed: false }, true)).toContain(
    'HOME',
  );
  expect(
    deviceBlock(
      {
        ...timed,
        homeConfirmed: false,
        estimatedPosition: 4,
        conveyorState: 'TIMED_DONE',
      },
      true,
    ),
  ).toContain('прибытие');
});

it('allows a USB-only controller to bind while describing the motion block', () => {
  const controller = gateway({
    capabilities: ['BUTTONS'],
    supportedActions: [],
    firmwareCompatible: false,
    safeToAcceptCommands: false,
    needsInspection: true,
    paused: true,
    conveyorState: 'E_STOP',
  });
  expect(buttonsAvailable(controller)).toBe(true);
  expect(deviceBlock(controller, true)).toMatch(/двигатель заблокирован/i);
});
