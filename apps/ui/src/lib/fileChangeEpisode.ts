import { useSyncExternalStore } from "react";

/** Collapsed-console strip for one add/delete of recordings or annotations. */
export type FileChangeEpisode = {
  statusKey: string;
  done: number;
  total: number;
};

let current: FileChangeEpisode | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getFileChangeEpisode(): FileChangeEpisode | null {
  return current;
}

export function subscribeFileChangeEpisode(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setFileChangeEpisode(next: FileChangeEpisode | null): void {
  current = next;
  emit();
}

export function isFileChangeEpisodeActive(): boolean {
  return current != null;
}

export function useFileChangeEpisode(): FileChangeEpisode | null {
  return useSyncExternalStore(
    subscribeFileChangeEpisode,
    getFileChangeEpisode,
    getFileChangeEpisode,
  );
}

/** 0–100 even when nothing has finished yet. */
export function episodeBarPercent(episode: FileChangeEpisode): number {
  if (episode.total <= 0) return 0;
  const ratio = episode.done / episode.total;
  return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
}
