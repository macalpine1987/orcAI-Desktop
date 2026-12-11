import { describe, expect, it } from "vitest";
import { flushChannelWrite, queueChannelWrite, type ChannelWrite } from "./recordingChannelWrite";

describe("recordingChannelWrite", () => {
  it("keeps a second edit on the in-flight write instead of starting another", () => {
    const writes = new Map<string, ChannelWrite>();
    expect(queueChannelWrite(writes, "a.wav", 2)).toBe(true);
    expect(queueChannelWrite(writes, "a.wav", 3)).toBe(false);
    expect(writes.get("a.wav")?.desired).toBe(3);
  });

  it("sends the later channel after the earlier request finishes", async () => {
    const writes = new Map<string, ChannelWrite>();
    queueChannelWrite(writes, "a.wav", 2);
    const write = writes.get("a.wav")!;
    const sent: number[] = [];
    let releaseFirst: () => void = () => {};
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const done = flushChannelWrite(write, async (channel) => {
      sent.push(channel);
      if (channel === 2) {
        queueChannelWrite(writes, "a.wav", 3);
        await first;
      }
    });
    releaseFirst();
    await done;
    expect(sent).toEqual([2, 3]);
    expect(write.inflight).toBe(false);
    expect(write.desired).toBe(3);
  });

  it("retries the latest channel when an older request fails", async () => {
    const writes = new Map<string, ChannelWrite>();
    queueChannelWrite(writes, "a.wav", 2);
    const write = writes.get("a.wav")!;
    const sent: number[] = [];
    await flushChannelWrite(write, async (channel) => {
      sent.push(channel);
      if (channel === 2) {
        queueChannelWrite(writes, "a.wav", 4);
        throw new Error("stale");
      }
    });
    expect(sent).toEqual([2, 4]);
  });

  it("rejects when the latest request fails", async () => {
    const writes = new Map<string, ChannelWrite>();
    queueChannelWrite(writes, "a.wav", 2);
    const write = writes.get("a.wav")!;
    await expect(
      flushChannelWrite(write, async () => {
        throw new Error("disk");
      }),
    ).rejects.toThrow("disk");
    expect(write.inflight).toBe(false);
  });
});
