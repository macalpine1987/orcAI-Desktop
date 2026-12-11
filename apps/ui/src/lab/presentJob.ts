import type { JobRecord } from "../api/jobs";

/** A finished import must stay visible. Pin only while the queue can still move on. */
export function shouldPinPresentedJob(status: JobRecord["status"]): boolean {
  return status === "pending" || status === "running";
}
