import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFunction } from "i18next";

const {
  pickDirectoryMock,
  isTauriMock,
  registerProjectMock,
  applyActiveProjectMock,
} = vi.hoisted(() => ({
  pickDirectoryMock: vi.fn(),
  isTauriMock: vi.fn(),
  registerProjectMock: vi.fn(),
  applyActiveProjectMock: vi.fn(),
}));

vi.mock("../platform/dialog", () => ({
  pickDirectory: pickDirectoryMock,
}));

vi.mock("../platform/tauri", () => ({
  isTauri: isTauriMock,
}));

vi.mock("../api/projects", () => ({
  registerProject: registerProjectMock,
  ProjectNameTakenError: class ProjectNameTakenError extends Error {
    readonly conflicts: { reason: string; display_name?: string; path?: string }[];

    constructor(
      conflicts: { reason: string; display_name?: string; path?: string }[],
    ) {
      super("project_name_conflict");
      this.name = "ProjectNameTakenError";
      this.conflicts = conflicts;
    }
  },
}));

vi.mock("../workspace/project", () => ({
  applyActiveProject: applyActiveProjectMock,
}));

import { ProjectNameTakenError } from "../api/projects";
import { switchHomeProjectFolder } from "./switchHomeProject";

const t = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}:${JSON.stringify(opts)}` : key) as unknown as TFunction;

describe("switchHomeProjectFolder", () => {
  beforeEach(() => {
    pickDirectoryMock.mockReset();
    isTauriMock.mockReset();
    registerProjectMock.mockReset();
    applyActiveProjectMock.mockReset();
    isTauriMock.mockReturnValue(true);
  });

  it("asks for the desktop app when the folder picker is unavailable", async () => {
    isTauriMock.mockReturnValue(false);
    await expect(switchHomeProjectFolder(t)).resolves.toBe("projects.desktopRequired");
    expect(pickDirectoryMock).not.toHaveBeenCalled();
  });

  it("does nothing when the folder dialog is cancelled", async () => {
    pickDirectoryMock.mockResolvedValue(null);
    await expect(switchHomeProjectFolder(t)).resolves.toBeNull();
    expect(registerProjectMock).not.toHaveBeenCalled();
  });

  it("registers the chosen folder and makes it the active project", async () => {
    const project = { id: "p2", path: "/data/Other" };
    pickDirectoryMock.mockResolvedValue("/data/Other");
    registerProjectMock.mockResolvedValue(project);
    await expect(switchHomeProjectFolder(t)).resolves.toBeNull();
    expect(pickDirectoryMock).toHaveBeenCalledWith("projects.pickFolderTitle");
    expect(registerProjectMock).toHaveBeenCalledWith("/data/Other");
    expect(applyActiveProjectMock).toHaveBeenCalledWith(project);
  });

  it("returns a name-conflict message when the folder name is already taken", async () => {
    pickDirectoryMock.mockResolvedValue("/data/Other");
    registerProjectMock.mockRejectedValue(
      new ProjectNameTakenError([
        { reason: "display_name", display_name: "Other" },
      ]),
    );
    await expect(switchHomeProjectFolder(t)).resolves.toContain(
      "projects.nameTakenWithExisting",
    );
    expect(applyActiveProjectMock).not.toHaveBeenCalled();
  });

  it("returns the sidecar message when the folder cannot be opened", async () => {
    pickDirectoryMock.mockResolvedValue("/data/missing");
    registerProjectMock.mockRejectedValue(new Error("Directory not found: /data/missing"));
    await expect(switchHomeProjectFolder(t)).resolves.toContain("Directory not found");
  });
});
