/** Value for orcAI `-ep`: a JSON file path, or a JSON array of name fragments. */
export function recordingTableExcludePatterns(
  names: string,
  filePath: string | null,
): string | undefined {
  const file = filePath?.trim();
  if (file) return file;
  const parts = names
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return undefined;
  return JSON.stringify(parts);
}
