import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { formatImportFailureReason } from "../../lib/importProjectAudio";
import {
  importQueueCounts,
  type ProjectImportQueueState,
} from "../../lib/projectImportQueue";

type Props = {
  queue: ProjectImportQueueState;
  onCancel?: () => void;
  onDismiss?: () => void;
};

export function ProjectImportQueuePanel({
  queue,
  onCancel,
  onDismiss,
}: Props) {
  const { t } = useTranslation();
  const counts = importQueueCounts(queue.items);
  const settled = counts.done + counts.error;
  const active = counts.running > 0 || counts.queued > 0;
  const pct =
    counts.total > 0 ? Math.round((settled / counts.total) * 100) : 0;
  const titleKey =
    queue.kind === "wav"
      ? "projects.studio.importQueue.titleWav"
      : "projects.studio.importQueue.titleAnn";

  return (
    <div
      className={clsx(
        "ps-import-queue",
        active ? "is-active" : "is-settled",
      )}
      role="status"
      aria-live="polite"
      aria-label={t(titleKey)}
    >
      <div className="ps-import-queue-head">
        <div className="ps-import-queue-title-row">
          <p className="ps-import-queue-title">{t(titleKey)}</p>
          <span className="ps-import-queue-count">
            {t("projects.studio.importQueue.progress", {
              done: settled,
              total: counts.total,
            })}
          </span>
        </div>
        <div className="ps-import-queue-actions">
          {active && onCancel ? (
            <button
              type="button"
              className="ps-btn ps-btn-sm"
              disabled={queue.cancelling}
              onClick={onCancel}
            >
              {queue.cancelling
                ? t("projects.studio.importQueue.cancelling")
                : t("projects.studio.importQueue.cancel")}
            </button>
          ) : null}
          {!active && onDismiss ? (
            <button
              type="button"
              className="ps-btn ps-btn-sm"
              onClick={onDismiss}
            >
              {t("projects.studio.importQueue.dismiss")}
            </button>
          ) : null}
        </div>
      </div>
      <div
        className="ps-import-queue-bar"
        aria-hidden
      >
        <div
          className={clsx(
            "ps-import-queue-bar-fill",
            counts.error > 0 && settled === counts.total && "is-partial",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <ul className="ps-import-queue-list">
        {queue.items.map((item) => (
          <li
            key={item.path}
            className={clsx("ps-import-queue-row", `is-${item.status}`)}
            title={
              item.error
                ? `${item.name}: ${formatImportFailureReason(item.error, t)}`
                : item.path
            }
          >
            <span
              className={clsx("ps-import-queue-led", `is-${item.status}`)}
              aria-hidden
            />
            <span className="ps-import-queue-name">{item.name}</span>
            <span className="ps-import-queue-status">
              {item.status === "queued"
                ? t("projects.studio.importQueue.statusQueued")
                : item.status === "running"
                  ? t("projects.studio.importQueue.statusRunning")
                  : item.status === "done"
                    ? item.paired === false
                      ? t("projects.studio.importQueue.statusDoneUnpaired")
                      : item.paired === true
                        ? t("projects.studio.importQueue.statusDonePaired")
                        : t("projects.studio.importQueue.statusDone")
                    : item.error === "duplicate"
                      ? t("projects.studio.importQueue.statusDuplicate")
                      : t("projects.studio.importQueue.statusError")}
            </span>
          </li>
        ))}
      </ul>
      {counts.error > 0 && !active ? (
        <p className="ps-import-queue-foot">
          {t("projects.studio.importQueue.errorsFoot", { count: counts.error })}
        </p>
      ) : null}
    </div>
  );
}
