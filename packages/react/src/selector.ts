import { useMemo, useSyncExternalStore } from "react";
import type { RunState, RunStore } from "@react-agent-runtime/state";

export type RunSelector<Selection> = (state: RunState) => Selection;
export type SelectionEquality<Selection> = (
  previous: Selection,
  current: Selection,
) => boolean;

export function useRunSelector<Selection>(
  store: Pick<RunStore, "getSnapshot" | "getInitialSnapshot" | "subscribe">,
  selector: RunSelector<Selection>,
  equals: SelectionEquality<Selection>,
): Selection {
  const [getSelection, getServerSelection] = useMemo(() => {
    let cached: { snapshot: RunState; selection: Selection } | undefined;

    function select(snapshot: RunState): Selection {
      if (cached?.snapshot === snapshot) return cached.selection;

      const next = selector(snapshot);
      const selection =
        cached && equals(cached.selection, next) ? cached.selection : next;
      cached = { snapshot, selection };
      return selection;
    }

    return [
      () => select(store.getSnapshot()),
      () => select(store.getInitialSnapshot()),
    ] as const;
  }, [store, selector, equals]);

  return useSyncExternalStore(
    store.subscribe,
    getSelection,
    getServerSelection,
  );
}
