import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import type { ButtonEvent, Control } from './schemas';
import type { InputContext, InputDiagnostics } from './input';

export interface ControllerPrefs {
  hints: boolean;
  contrast: boolean;
  largeFocus: boolean;
  testing: boolean;
  dark: boolean;
}
export interface HardwareContextValue {
  phase: 'idle' | 'waiting' | 'binding' | 'bound' | 'error';
  control?: Control;
  target?: string;
  error?: string;
  last?: ButtonEvent;
  diagnostics: InputDiagnostics;
  stompConnected: boolean;
  prefs: ControllerPrefs;
  setPref(key: keyof ControllerPrefs, value: boolean): void;
  bind(device: string): void;
  release(): void;
  input?: Pick<InputContext, 'key' | 'label' | 'hints' | 'selectedOrder'>;
  register(input: InputContext): () => void;
}
const defaultPrefs = {
  hints: true,
  contrast: false,
  largeFocus: false,
  testing: false,
  dark: true,
};
export const preferenceLabels = {
  hints: 'Подсказки пульта',
  contrast: 'Высокий контраст',
  largeFocus: 'Увеличенный контур выбора',
  testing: 'Режим проверки пульта',
  dark: 'Тёмная тема кухни',
} satisfies Record<keyof ControllerPrefs, string>;
export const controllerPreferenceKeys = Object.keys(
  preferenceLabels,
) as (keyof ControllerPrefs)[];
export const HardwareContext = createContext<HardwareContextValue>({
  phase: 'idle',
  diagnostics: { received: 0, handled: 0, dropped: 0 },
  stompConnected: false,
  prefs: defaultPrefs,
  setPref() {},
  bind() {},
  release() {},
  register: () => () => {},
});
export const useHardware = () => useContext(HardwareContext);
export function useControllerInput(input: InputContext) {
  const { register } = useHardware();
  const latest = useRef(input.handle);
  useLayoutEffect(() => {
    latest.current = input.handle;
  });
  const { key, label, modal, repeat, selectedOrder } = input;
  const { UP, DOWN, LEFT, RIGHT, YES, NO } = input.hints;
  useLayoutEffect(
    () =>
      register({
        key,
        label,
        modal,
        repeat,
        selectedOrder,
        hints: { UP, DOWN, LEFT, RIGHT, YES, NO },
        handle: (button) => latest.current(button),
      }),
    [
      register,
      key,
      label,
      modal,
      repeat,
      selectedOrder,
      UP,
      DOWN,
      LEFT,
      RIGHT,
      YES,
      NO,
    ],
  );
}
export { defaultPrefs };
