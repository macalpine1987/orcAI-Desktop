import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { SpectrogramColormapCanvas } from "./SpectrogramColormapCanvas";

const tiles = vi.hoisted(() => ({
  fetchSpectrogramTileBlob: vi.fn(async () => new Blob([new Uint8Array([0, 1, 2, 3])])),
}));

vi.mock("../lib/spectrogramTileCache", () => ({
  fetchSpectrogramTileBlob: (...args: unknown[]) => tiles.fetchSpectrogramTileBlob(...args),
}));

afterEach(() => {
  tiles.fetchSpectrogramTileBlob.mockReset();
  tiles.fetchSpectrogramTileBlob.mockResolvedValue(new Blob([new Uint8Array([0, 1, 2, 3])]));
});

describe("SpectrogramColormapCanvas", () => {
  it("paints a grayscale tile and reports a failed fetch", async () => {
    const loaded = vi.fn();
    const failed = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      async () => ({ width: 2, height: 2, close() {} }),
    );
    window.HTMLCanvasElement.prototype.getContext = (() =>
      ({
        drawImage() {},
        getImageData: () => ({ data: new Uint8ClampedArray(16) }),
        putImageData() {},
        clearRect() {},
      }) as unknown) as typeof HTMLCanvasElement.prototype.getContext;
    const view = renderWithProviders(
      <SpectrogramColormapCanvas
        grayTileUrl="/tile/01"
        colormap="viridis"
        reloadToken="1"
        fileKey="01.wav"
        width={2}
        height={2}
        alt="spectrogram"
        onLoaded={loaded}
        onFailed={failed}
      />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    view.unmount();
    tiles.fetchSpectrogramTileBlob.mockRejectedValue(new Error("tile missing"));
    const again = renderWithProviders(
      <SpectrogramColormapCanvas
        grayTileUrl="/tile/02"
        colormap="gray"
        reloadToken="2"
        fileKey="02.wav"
        width={2}
        height={2}
        alt="spectrogram"
        onFailed={failed}
      />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(failed).toHaveBeenCalled();
    again.unmount();
  });
});
