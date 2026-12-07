import type { RunEvent, RunListener } from "./contracts.js";

export function createEventHub() {
  const listeners = new Set<{ listener: RunListener }>();
  const pending: RunEvent[] = [];
  let delivering = false;

  return {
    subscribe(listener: RunListener): () => void {
      const subscription = { listener };
      listeners.add(subscription);
      return () => {
        listeners.delete(subscription);
      };
    },

    publish(event: RunEvent): void {
      pending.push(event);
      if (delivering) return;

      delivering = true;
      try {
        // A listener can start or cancel a run. Deliver those events after this event.
        for (const queuedEvent of pending) {
          for (const { listener } of [...listeners]) {
            try {
              const delivery = listener(queuedEvent);
              if (delivery) void Promise.resolve(delivery).catch(() => {});
            } catch {
              // Observers cannot change the outcome of a run.
            }
          }
        }
      } finally {
        pending.length = 0;
        delivering = false;
      }
    },
  };
}
