import type { ComputeDevice } from "../preferences/storage";
import type { ServicePhase } from "../sidecar/sidecarTypes";

/**
 * CPU/GPU switch restarts the runtime when Sidecar or the engine is already
 * up, starting, or stopping. A fully stopped pair only stores the choice.
 */
export function computeDeviceChangeRestartsRuntime(
  online: boolean,
  sidecarPhase: ServicePhase,
  enginePhase: ServicePhase,
): boolean {
  return (
    online ||
    sidecarPhase === "starting" ||
    sidecarPhase === "stopping" ||
    enginePhase === "running" ||
    enginePhase === "starting" ||
    enginePhase === "stopping"
  );
}

export async function applyComputeDeviceChange(args: {
  device: ComputeDevice;
  current: ComputeDevice;
  online: boolean;
  sidecarPhase: ServicePhase;
  enginePhase: ServicePhase;
  setComputeDevice: (device: ComputeDevice) => void;
  restart: (device: ComputeDevice) => Promise<void>;
  onError: (err: unknown) => void;
}): Promise<void> {
  if (args.device === args.current) return;
  // Persist first so an in-flight Launch reads the new device.
  args.setComputeDevice(args.device);
  if (
    !computeDeviceChangeRestartsRuntime(
      args.online,
      args.sidecarPhase,
      args.enginePhase,
    )
  ) {
    return;
  }
  try {
    await args.restart(args.device);
  } catch (err) {
    args.setComputeDevice(args.current);
    args.onError(err);
  }
}
