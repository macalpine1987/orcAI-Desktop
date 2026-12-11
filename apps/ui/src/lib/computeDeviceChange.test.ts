import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { applyComputeDeviceChange } from "./computeDeviceChange";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("compute device change while Sidecar is starting", () => {
  it("stores the choice and does not restart when both are stopped", async () => {
    const setComputeDevice = vi.fn();
    const restart = vi.fn();
    const onError = vi.fn();
    await applyComputeDeviceChange({
      device: "gpu",
      current: "cpu",
      online: false,
      sidecarPhase: "stopped",
      enginePhase: "stopped",
      setComputeDevice,
      restart,
      onError,
    });
    expect(setComputeDevice).toHaveBeenCalledTimes(1);
    expect(setComputeDevice).toHaveBeenCalledWith("gpu");
    expect(restart).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("restarts with the new device while Sidecar is starting", async () => {
    const setComputeDevice = vi.fn();
    const restart = vi.fn().mockResolvedValue(undefined);
    await applyComputeDeviceChange({
      device: "gpu",
      current: "cpu",
      online: false,
      sidecarPhase: "starting",
      enginePhase: "stopped",
      setComputeDevice,
      restart,
      onError: vi.fn(),
    });
    expect(setComputeDevice.mock.calls.map((call) => call[0])).toEqual(["gpu"]);
    expect(restart).toHaveBeenCalledTimes(1);
    expect(restart).toHaveBeenCalledWith("gpu");
    expect(setComputeDevice.mock.invocationCallOrder[0]).toBeLessThan(
      restart.mock.invocationCallOrder[0],
    );
  });

  it("restores the previous device when the restart fails", async () => {
    const setComputeDevice = vi.fn();
    const onError = vi.fn();
    const failure = new Error("restart failed");
    await applyComputeDeviceChange({
      device: "gpu",
      current: "cpu",
      online: true,
      sidecarPhase: "running",
      enginePhase: "running",
      setComputeDevice,
      restart: vi.fn().mockRejectedValue(failure),
      onError,
    });
    expect(setComputeDevice.mock.calls.map((call) => call[0])).toEqual([
      "gpu",
      "cpu",
    ]);
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("ignores selecting the device that is already stored", async () => {
    const setComputeDevice = vi.fn();
    const restart = vi.fn();
    await applyComputeDeviceChange({
      device: "cpu",
      current: "cpu",
      online: true,
      sidecarPhase: "running",
      enginePhase: "running",
      setComputeDevice,
      restart,
      onError: vi.fn(),
    });
    expect(setComputeDevice).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
  });

  it("startAll reads the device at the engine start call", () => {
    const life = readFileSync(
      join(repo, "apps/ui/src/sidecar/useRuntimeLifecycle.ts"),
      "utf8",
    );
    expect(life).toContain("invokeSidecarEngineStart(computeDeviceRef.current)");
    expect(life).not.toContain("invokeSidecarEngineStart(computeDevice)");
  });
});
