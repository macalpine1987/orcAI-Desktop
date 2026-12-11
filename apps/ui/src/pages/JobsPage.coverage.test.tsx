import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { JobsListProvider } from "../jobs/JobsListContext";
import { renderWithProviders } from "../test/render";
import { coverageJob, seedCoverageWorkspace } from "../test/coverageFixtures";

const fetchJobs = vi.hoisted(() => vi.fn());
const cancelJob = vi.hoisted(() => vi.fn());
const clearAllJobs = vi.hoisted(() => vi.fn());
const retryJob = vi.hoisted(() => vi.fn());

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
  cancelJob: (...args: unknown[]) => cancelJob(...args),
  clearAllJobs: (...args: unknown[]) => clearAllJobs(...args),
  retryJob: (...args: unknown[]) => retryJob(...args),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: true, engineReady: true }),
}));

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

import { JobsPage } from "./JobsPage";

function click(label: string) {
  const found = Array.from(document.body.querySelectorAll("button")).find(
    (node) => node.textContent?.trim() === label,
  );
  if (!found) throw new Error(`no button «${label}»`);
  act(() => found.click());
}

describe("JobsPage coverage", () => {
  beforeEach(async () => {
    seedCoverageWorkspace();
    fetchJobs.mockResolvedValue([
      coverageJob("running"),
      coverageJob("failed"),
      coverageJob("completed"),
    ]);
    cancelJob.mockResolvedValue(undefined);
    clearAllJobs.mockResolvedValue(undefined);
    retryJob.mockResolvedValue(coverageJob("pending"));
    await i18n.changeLanguage("ru");
  });

  it("filters the queue, cancels a running job, and clears history", async () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <JobsListProvider projectDir="/proj/Fjord">
          <JobsPage />
        </JobsListProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.textContent).toContain("predict");
    expect(view.container.textContent).toContain("Выполняется");

    click("Ошибки");
    expect(view.container.textContent).toContain("Ошибка");

    click("Активные");
    click("Отменить");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(cancelJob).toHaveBeenCalledWith("job-running");

    click("Все");
    click("Очистить");
    const danger = document.body.querySelector<HTMLButtonElement>(".ps-btn-danger");
    if (!danger) throw new Error("no clear confirm");
    act(() => danger.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(clearAllJobs).toHaveBeenCalledWith("/proj/Fjord");
    view.unmount();
  });
});
