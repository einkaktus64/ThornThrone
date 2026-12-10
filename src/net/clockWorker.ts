let timerId: ReturnType<typeof setInterval> | null = null;

self.onmessage = (event: MessageEvent<{ type: 'start' | 'stop'; intervalMs?: number }>) => {
  const msg = event.data;
  if (msg.type === 'start') {
    if (timerId !== null) {
      clearInterval(timerId);
    }
    const interval = msg.intervalMs ?? 50;
    timerId = setInterval(() => {
      self.postMessage({ type: 'tick', now: Date.now() });
    }, interval);
  } else if (msg.type === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
