import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import clsx from "clsx";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

/** Header text for step 3/4 fields the user left empty or unfinished. */
export function missingParameterMessage(
  labels: readonly string[],
  t: Translate,
): string | null {
  if (labels.length === 0) return null;
  if (labels.length === 1) {
    return t("wizard.paramMissing", { name: labels[0] });
  }
  return t("wizard.paramsMissing", { names: labels.join(", ") });
}

type Report = (id: string, label: string, empty: boolean) => void;

type WizardFieldErrorsContextValue = {
  showErrors: boolean;
  report: Report;
  has: (id: string) => boolean;
  labels: (prefix: string) => string[];
};

const WizardFieldErrorsContext = createContext<WizardFieldErrorsContextValue | null>(
  null,
);

export function useWizardFieldErrorState() {
  const mapRef = useRef(new Map<string, string>());
  const [version, setVersion] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  const report = useCallback<Report>((id, label, empty) => {
    if (!id) return;
    const map = mapRef.current;
    if (empty) {
      if (map.get(id) === label) return;
      map.set(id, label);
    } else if (map.has(id)) {
      map.delete(id);
    } else {
      return;
    }
    setVersion((n) => n + 1);
  }, []);

  const api = useMemo<WizardFieldErrorsContextValue>(
    () => ({
      showErrors,
      report,
      has: (id: string) => mapRef.current.has(id),
      labels: (prefix: string) =>
        [...mapRef.current.entries()]
          .filter(([id]) => id.startsWith(prefix))
          .map(([, label]) => label),
    }),
    [report, showErrors, version],
  );

  return { api, showErrors, setShowErrors, version };
}

export function WizardFieldErrorsProvider({
  value,
  children,
}: {
  value: WizardFieldErrorsContextValue;
  children: ReactNode;
}) {
  return (
    <WizardFieldErrorsContext.Provider value={value}>
      {children}
    </WizardFieldErrorsContext.Provider>
  );
}

/** Registers a visible field as empty. Returns whether to draw the error border. */
export function useWizardEmptyField(
  id: string | undefined,
  label: string,
  empty: boolean,
): boolean {
  const ctx = useContext(WizardFieldErrorsContext);
  const report = ctx?.report;
  useEffect(() => {
    if (!report || !id) return;
    report(id, label, empty);
    return () => report(id, label, false);
  }, [empty, id, label, report]);
  return Boolean(id && ctx?.showErrors && ctx.has(id));
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & {
  fieldId: string;
  fieldLabel: string;
  value: string;
  empty: boolean;
};

/** Text parameter that stays in the step-3/4 empty check. */
export function WizardTextInput({
  fieldId,
  fieldLabel,
  empty,
  className,
  ...rest
}: TextProps) {
  const invalid = useWizardEmptyField(fieldId, fieldLabel, empty);
  return (
    <input
      {...rest}
      className={clsx(className, invalid && "is-invalid")}
    />
  );
}
