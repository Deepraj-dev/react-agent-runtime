export async function abortable<Value>(
  signal: AbortSignal,
  action: () => Promise<Value>,
): Promise<Value> {
  signal.throwIfAborted();

  let abort: () => void = () => {};
  const cancelled = new Promise<never>((_resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });

  try {
    return await Promise.race([cancelled, action()]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
