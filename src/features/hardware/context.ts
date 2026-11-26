import { createContext, useContext, useLayoutEffect } from 'react';
import type { ButtonEvent, Control } from './schemas';
import type { InputContext } from './input';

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
  prefs: ControllerPrefs;
  setPref(key: keyof ControllerPrefs, value: boolean): void;
  bind(device: string): void;
  release(): void;
  input?: { label: string; hints: InputContext['hints'] };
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
  prefs: defaultPrefs,
  setPref() {},
  bind() {},
  release() {},
  register: () => () => {},
});
export const useHardware = () => useContext(HardwareContext);
export function useControllerInput(input: InputContext) {
  const { register } = useHardware();
  useLayoutEffect(() => register(input), [register, input]);
}
export { defaultPrefs };
