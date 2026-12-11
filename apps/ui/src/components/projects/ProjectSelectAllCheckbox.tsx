import { useEffect, useRef } from "react";

type Props = {
  allSelected: boolean;
  someSelected: boolean;
  disabled?: boolean;
  label: string;
  onSelectAll: () => void;
  onClearSelection: () => void;
};

/** Header checkbox in the column left of «Файл». A check selects every row. */
export function ProjectSelectAllCheckbox({
  allSelected,
  someSelected,
  disabled,
  label,
  onSelectAll,
  onClearSelection,
}: Props) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = someSelected && !allSelected;
  }, [someSelected, allSelected]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={allSelected}
      disabled={disabled}
      aria-label={label}
      onChange={() => {
        if (allSelected) onClearSelection();
        else onSelectAll();
      }}
    />
  );
}
