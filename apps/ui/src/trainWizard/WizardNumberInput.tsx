import { useEffect, useState, type InputHTMLAttributes } from "react";
import clsx from "clsx";
import { commitWizardNumber } from "./defaults";
import { useWizardEmptyField } from "./wizardFieldErrors";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "inputMode"
> & {
  value: number;
  onValue: (next: number) => void;
  /** Step field id, `spectro.nfft`. Omitted fields are not checked on Next. */
  fieldId?: string;
  /** Label named in the header when this field is empty. */
  fieldLabel?: string;
};

/**
 * Numeric wizard field that can be cleared and retyped.
 * A finished number is written to the draft. An empty or unfinished value
 * stays on screen so Next can point at it.
 */
export function WizardNumberInput({
  value,
  onValue,
  onFocus,
  onBlur,
  fieldId,
  fieldLabel,
  className,
  disabled,
  ...rest
}: Props) {
  const [override, setOverride] = useState<string | null>(null);
  useEffect(() => {
    setOverride(null);
  }, [value]);
  const blank =
    !disabled && override !== null && commitWizardNumber(override) == null;
  const invalid = useWizardEmptyField(fieldId, fieldLabel ?? "", blank);
  return (
    <input
      {...rest}
      className={clsx(className, invalid && "is-invalid")}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      value={override ?? String(value)}
      onFocus={(e) => {
        setOverride((prev) => prev ?? e.currentTarget.value);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setOverride(raw);
        const next = commitWizardNumber(raw);
        if (next != null) onValue(next);
      }}
      onBlur={(e) => {
        setOverride((prev) => {
          if (prev != null && commitWizardNumber(prev) != null) return null;
          return prev;
        });
        onBlur?.(e);
      }}
    />
  );
}
