/** One in-flight channel save per recording. Later edits wait and are the value that sticks. */

export type ChannelWrite = {
  desired: number;
  inflight: boolean;
};

/** Remember `channel`. Returns true when the caller must start `flushChannelWrite`. */
export function queueChannelWrite(
  writes: Map<string, ChannelWrite>,
  recording: string,
  channel: number,
): boolean {
  const current = writes.get(recording);
  if (current) {
    current.desired = channel;
    if (current.inflight) return false;
    current.inflight = true;
    return true;
  }
  writes.set(recording, { desired: channel, inflight: true });
  return true;
}

/**
 * Send `write.desired` until a request finishes for the channel the user
 * last chose. A superseded failure is retried with the newer channel.
 */
export async function flushChannelWrite(
  write: ChannelWrite,
  send: (channel: number) => Promise<void>,
): Promise<void> {
  try {
    while (true) {
      const sending = write.desired;
      try {
        await send(sending);
      } catch (err) {
        if (write.desired !== sending) continue;
        throw err;
      }
      if (write.desired !== sending) continue;
      return;
    }
  } finally {
    write.inflight = false;
  }
}
