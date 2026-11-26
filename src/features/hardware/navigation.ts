import { useLayoutEffect, useState, type RefObject } from 'react';
import type { ButtonName } from './schemas';

export interface Selection {
  id: string;
  index: number;
}
export function reconcile(
  ids: readonly string[],
  current?: Selection,
): Selection | undefined {
  if (!ids.length) return undefined;
  const same = current ? ids.indexOf(current.id) : -1;
  const index =
    same >= 0 ? same : Math.min(current?.index ?? 0, ids.length - 1);
  return { id: ids[index], index };
}
export function move(
  ids: readonly string[],
  current: Selection | undefined,
  offset: number,
) {
  const selection = reconcile(ids, current);
  if (!selection) return undefined;
  const index = Math.min(ids.length - 1, Math.max(0, selection.index + offset));
  return { id: ids[index], index };
}

export type NavigationIntent =
  'previous' | 'next' | 'back' | 'forward' | 'select' | 'confirm' | 'ignore';
export function intent(
  mode: 'list' | 'actions' | 'confirmation' | 'details',
  button: ButtonName,
): NavigationIntent {
  if (button === 'NO') return 'back';
  if (mode === 'confirmation') return button === 'YES' ? 'confirm' : 'ignore';
  if (button === 'YES') return 'select';
  if (button === 'UP' || (mode === 'actions' && button === 'LEFT'))
    return 'previous';
  if (button === 'DOWN' || (mode === 'actions' && button === 'RIGHT'))
    return 'next';
  if (button === 'LEFT') return 'back';
  return 'forward';
}

export function useSelection(
  root: RefObject<HTMLDivElement | null>,
  ids: readonly string[],
  scope: string,
  visible: boolean,
) {
  const [selections, setSelections] = useState<
    Record<string, Selection | undefined>
  >({});
  const selection = reconcile(ids, selections[scope]);
  const [scrollRequest, requestScroll] = useState(0);
  const selected = selection?.id;
  const index = selection?.index;
  // Reconcile a changed snapshot before its rows receive input.
  if (
    selection &&
    (selections[scope]?.id !== selected || selections[scope]?.index !== index)
  ) {
    setSelections({ ...selections, [scope]: selection });
  }
  useLayoutEffect(() => {
    if (!visible || scrollRequest === 0) return;
    root.current
      ?.querySelector('[data-controller-selected="true"]')
      ?.scrollIntoView?.({
        block: 'nearest',
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')
          .matches
          ? 'instant'
          : 'smooth',
      });
  }, [root, selected, scope, visible, scrollRequest]);

  return {
    selected,
    select(id: string) {
      const next = ids.indexOf(id);
      if (next >= 0)
        setSelections((previous) => ({
          ...previous,
          [scope]: { id, index: next },
        }));
    },
    step(offset: number) {
      const next = move(ids, selection, offset);
      if (next?.id === selection?.id) return;
      requestScroll((value) => value + 1);
      setSelections((previous) => ({ ...previous, [scope]: next }));
    },
    marker: (id: string) =>
      visible && selected === id ? { 'data-controller-selected': 'true' } : {},
  };
}
