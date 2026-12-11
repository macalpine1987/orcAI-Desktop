import { useState } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { useSpectrogramAudioPlayback } from "./useSpectrogramAudioPlayback";

const side = vi.hoisted(() => ({ online: true, engineReady: true, sidecarPhase: "running" }));

vi.mock("../../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => side,
}));

function Harness({
  active = true,
  loop = false,
}: {
  active?: boolean;
  loop?: boolean;
}) {
  const [playhead, setPlayhead] = useState(1);
  const [sectionActive, setSectionActive] = useState(active);
  const player = useSpectrogramAudioPlayback({
    wavPath: "/proj/Fjord/recordings/01.wav",
    channel: 1,
    duration: 60,
    viewStart: 0,
    viewSpan: 20,
    playheadSec: playhead,
    onPlayheadChange: setPlayhead,
    segmentRange: { t0: 2, t1: 8 },
    loopRegion: loop ? { t0: 1, t1: 3 } : null,
    onLoopClear: () => undefined,
    hasTimeSelection: true,
    sectionActive,
  });
  return (
    <div data-panel tabIndex={0} onKeyDown={player.onPanelKeyDown}>
      {player.audioElement}
      <span data-src>{player.audioSrc ? "yes" : "no"}</span>
      <span data-playing>{player.playing ? "1" : "0"}</span>
      <span data-phase>{player.lcdTransport}</span>
      <span data-err>{player.loadError ?? ""}</span>
      <span data-head>{playhead}</span>
      <button type="button" onClick={player.togglePlay}>
        play
      </button>
      <button type="button" onClick={() => player.seekTo(12)}>
        seek
      </button>
      <button type="button" onClick={() => player.skipBy(5)}>
        skip
      </button>
      <button type="button" onClick={player.playDetectionClip}>
        clip
      </button>
      <button type="button" onClick={() => player.setVolume(0.4)}>
        vol
      </button>
      <button type="button" onClick={() => setSectionActive(false)}>
        hide
      </button>
    </div>
  );
}

describe("useSpectrogramAudioPlayback", () => {
  beforeEach(() => {
    side.online = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("loads the file, plays, seeks, and pauses from the keyboard", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-src]")?.textContent).toBe("yes");
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("play");
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("1");
    const panel = view.container.querySelector("[data-panel]")!;
    await act(async () => {
      panel.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("paused");
    await act(async () => {
      click("seek");
      panel.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
      click("vol");
    });
    expect(Number(view.container.querySelector("[data-head]")?.textContent)).toBeGreaterThan(1);
    view.unmount();
  });

  it("plays a detection clip and stops when the section hides", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("clip");
      await new Promise((r) => setTimeout(r, 20));
    });
    const audio = view.container.querySelector("audio");
    expect(audio?.getAttribute("src")).toMatch(/segment/);
    await act(async () => {
      click("hide");
    });
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("0");
    view.unmount();
  });

  it("follows the playhead and shows a load error", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const view = renderWithProviders(<Harness loop />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const audio = view.container.querySelector("audio")!;
    Object.defineProperty(audio, "currentTime", { value: 4, writable: true });
    await act(async () => {
      audio.dispatchEvent(new window.Event("loadeddata"));
      audio.dispatchEvent(new window.Event("play"));
      audio.dispatchEvent(new window.Event("timeupdate"));
    });
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("1");
    const panel = view.container.querySelector("[data-panel]")!;
    await act(async () => {
      panel.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
      panel.dispatchEvent(new window.KeyboardEvent("keydown", { key: "End", bubbles: true }));
      audio.dispatchEvent(new window.Event("error"));
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("0");
    view.unmount();
  });
});

function reactProps(el: Element): Record<string, (event: never) => void> | null {
  const key = Object.keys(el).find((name) => name.startsWith("__reactProps$"));
  if (!key) return null;
  return (el as unknown as Record<string, Record<string, (event: never) => void>>)[key] ?? null;
}

function Extra({
  disabled = false,
  segment = true,
  loop = false,
  lcd = false,
}: {
  disabled?: boolean;
  segment?: boolean;
  loop?: boolean;
  lcd?: boolean;
}) {
  const [wav, setWav] = useState("/proj/Fjord/recordings/01.wav");
  const [channel, setChannel] = useState(1);
  const [playhead, setPlayhead] = useState(1);
  const [sectionActive, setSectionActive] = useState(true);
  const [clears, setClears] = useState(0);
  const [bump, setBump] = useState(0);
  const player = useSpectrogramAudioPlayback({
    wavPath: wav,
    channel,
    duration: 60,
    viewStart: 0,
    viewSpan: 20,
    playheadSec: playhead,
    onPlayheadChange: setPlayhead,
    lcdWindowRange: lcd ? { t0: 4, t1: 9 } : null,
    segmentRange: segment ? { t0: 2, t1: 8 } : null,
    loopRegion: loop ? { t0: 1, t1: 3 } : null,
    onLoopClear: () => setClears((n) => n + 1),
    hasTimeSelection: false,
    disabled,
    sectionActive,
  });
  return (
    <div data-panel tabIndex={0} onKeyDown={player.onPanelKeyDown}>
      {player.audioElement}
      <input data-field />
      <span data-src>{player.audioSrc ?? ""}</span>
      <span data-playing>{player.playing ? "1" : "0"}</span>
      <span data-phase>{player.lcdTransport}</span>
      <span data-scope>{player.playScope}</span>
      <span data-err>{player.loadError ?? ""}</span>
      <span data-head>{playhead}</span>
      <span data-lcd>{player.lcdWindowT0}</span>
      <span data-clears>{clears}</span>
      <span data-bump>{bump}</span>
      <span data-rate>{player.rate}</span>
      <button type="button" onClick={player.togglePlay}>
        play
      </button>
      <button type="button" onClick={() => void player.startPlayback()}>
        again
      </button>
      <button type="button" onClick={() => player.seekTo(12, { pause: false })}>
        keep
      </button>
      <button type="button" onClick={() => player.setPlayScope("view")}>
        view
      </button>
      <button type="button" onClick={() => player.setRate(1.5)}>
        rate
      </button>
      <button type="button" onClick={player.stopPlayback}>
        stop
      </button>
      <button type="button" onClick={player.exitSegmentClip}>
        exit
      </button>
      <button type="button" onClick={player.playDetectionClip}>
        clip
      </button>
      <button type="button" onClick={() => player.onScrub(6)}>
        scrub
      </button>
      <button type="button" onClick={() => setPlayhead(50)}>
        head
      </button>
      <button type="button" onClick={() => setSectionActive(false)}>
        hide
      </button>
      <button type="button" onClick={() => setWav("")}>
        clear-wav
      </button>
      <button type="button" onClick={() => setChannel(2)}>
        channel
      </button>
      <button type="button" onClick={() => setBump((n) => n + 1)}>
        bump
      </button>
    </div>
  );
}

function click(view: { container: HTMLElement }, label: string) {
  const button = Array.from(view.container.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

function key(
  panel: HTMLElement,
  init: { key: string; shiftKey?: boolean; target?: EventTarget },
) {
  act(() => {
    reactProps(panel)?.onKeyDown?.({
      key: init.key,
      shiftKey: Boolean(init.shiftKey),
      target: init.target ?? panel,
      preventDefault() {},
    } as never);
  });
}

describe("useSpectrogramAudioPlayback extra branches", () => {
  beforeEach(() => {
    side.online = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("seeks inside a loop, a view, and a segment, and reports a play failure", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const looped = renderWithProviders(<Extra loop />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const loopAudio = looped.container.querySelector("audio")!;
    click(looped, "play");
    expect(loopAudio.currentTime).toBe(1);
    click(looped, "head");
    click(looped, "again");
    expect(loopAudio.currentTime).toBe(1);
    expect(looped.container.querySelector("[data-head]")?.textContent).toBe("1");
    click(looped, "keep");
    expect(looped.container.querySelector("[data-playing]")?.textContent).toBe("1");
    looped.unmount();

    const view = renderWithProviders(<Extra />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    click(view, "view");
    click(view, "head");
    const audio = view.container.querySelector("audio")!;
    click(view, "play");
    expect(audio.currentTime).toBe(0);
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      value: 19.99,
      writable: true,
    });
    await act(async () => {
      audio.dispatchEvent(new window.Event("timeupdate"));
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("idle");
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      value: 5,
      writable: true,
    });
    click(view, "play");
    await act(async () => {
      audio.dispatchEvent(new window.Event("timeupdate"));
    });
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("0");

    Object.defineProperty(audio, "readyState", { configurable: true, get: () => 4 });
    click(view, "clip");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(view.container.querySelector("[data-src]")?.textContent).toContain("segment");
    expect(play).toHaveBeenCalled();
    Object.defineProperty(audio, "duration", { value: 6, configurable: true });
    Object.defineProperty(audio, "currentTime", { value: 5.99, writable: true });
    await act(async () => {
      audio.dispatchEvent(new window.Event("timeupdate"));
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("idle");
    click(view, "scrub");
    expect(Number(view.container.querySelector("[data-head]")?.textContent)).toBe(6);
    click(view, "rate");
    expect(audio.playbackRate).toBe(1.5);
    click(view, "exit");
    expect(view.container.querySelector("[data-scope]")?.textContent).toBe("file");
    click(view, "stop");
    expect(view.container.querySelector("[data-clears]")?.textContent).toBe("1");
    expect(view.container.querySelector("[data-head]")?.textContent).toBe("0");
    view.unmount();

    play.mockRejectedValue(new Error("no output"));
    const failed = renderWithProviders(<Extra segment={false} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    click(failed, "play");
    await act(async () => {
      await Promise.resolve();
    });
    expect(failed.container.querySelector("[data-playing]")?.textContent).toBe("0");
    expect(failed.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    click(failed, "scrub");
    expect(Number(failed.container.querySelector("[data-head]")?.textContent)).toBe(6);
    failed.unmount();
  });

  it("ignores keys when disabled or focused in a field, and pauses when the section hides", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const view = renderWithProviders(<Extra />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const panel = view.container.querySelector<HTMLElement>("[data-panel]")!;
    const field = view.container.querySelector("input")!;
    click(view, "play");
    key(panel, { key: " ", target: field });
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("1");
    key(panel, { key: "ArrowLeft", shiftKey: true });
    key(panel, { key: "ArrowLeft" });
    key(panel, { key: "x" });
    expect(Number(view.container.querySelector("[data-head]")?.textContent)).toBeLessThan(1);
    const audio = view.container.querySelector("audio")!;
    Object.defineProperty(audio, "paused", { configurable: true, get: () => false });
    click(view, "hide");
    expect(pause).toHaveBeenCalled();
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("paused");
    click(view, "channel");
    expect(view.container.querySelector("[data-playing]")?.textContent).toBe("0");
    view.unmount();

    const disabled = renderWithProviders(<Extra disabled />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const disabledPanel = disabled.container.querySelector<HTMLElement>("[data-panel]")!;
    key(disabledPanel, { key: "ArrowRight" });
    expect(disabled.container.querySelector("[data-head]")?.textContent).toBe("1");
    disabled.unmount();

    side.online = false;
    const offline = renderWithProviders(<Extra />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    click(offline, "bump");
    expect(offline.container.querySelector("[data-src]")?.textContent).toBe("");
    click(offline, "play");
    expect(offline.container.querySelector("[data-playing]")?.textContent).toBe("0");
    const offlinePanel = offline.container.querySelector<HTMLElement>("[data-panel]")!;
    key(offlinePanel, { key: "Home" });
    expect(offline.container.querySelector("[data-head]")?.textContent).toBe("1");
    offline.unmount();
  });

  it("waits for canplay, drops the clip listener, and clears a missing file", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const view = renderWithProviders(<Extra lcd />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(view.container.querySelector("[data-lcd]")?.textContent).toBe("4");
    const audio = view.container.querySelector("audio")!;
    Object.defineProperty(audio, "readyState", { configurable: true, get: () => 0 });
    click(view, "clip");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(play).not.toHaveBeenCalled();
    await act(async () => {
      audio.dispatchEvent(new window.Event("canplay"));
    });
    expect(play).toHaveBeenCalled();
    click(view, "exit");
    play.mockClear();
    await act(async () => {
      audio.dispatchEvent(new window.Event("canplay"));
    });
    expect(play).not.toHaveBeenCalled();

    const noClip = renderWithProviders(<Extra segment={false} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    click(noClip, "clip");
    expect(noClip.container.querySelector("[data-scope]")?.textContent).toBe("file");
    click(noClip, "clear-wav");
    expect(noClip.container.querySelector("[data-src]")?.textContent).toBe("");
    click(noClip, "stop");
    expect(noClip.container.querySelector("[data-head]")?.textContent).toBe("0");
    noClip.unmount();
    view.unmount();
  });
});
