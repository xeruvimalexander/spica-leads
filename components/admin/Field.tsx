export function Field({
  name,
  label,
  error,
  defaultValue,
  type = "text",
  required,
  multiline,
  maxLength,
  autoComplete,
}: {
  name: string;
  label: string;
  error?: string;
  defaultValue?: string;
  type?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  autoComplete?: string;
}) {
  const id = `f-${name}`;
  const cls = `mt-1 w-full rounded-md border bg-white px-3 py-2 text-ink ${error ? "border-signal" : "border-line"}`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {required && <span className="text-signal"> *</span>}
      </label>
      {multiline ? (
        <textarea id={id} name={name} defaultValue={defaultValue} rows={3} maxLength={maxLength} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} className={cls} />
      ) : (
        <input id={id} name={name} type={type} defaultValue={defaultValue} maxLength={maxLength} autoComplete={autoComplete} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} className={cls} />
      )}
      {error && (
        <p id={`${id}-e`} className="mt-1 text-sm text-signal">
          {error}
        </p>
      )}
    </div>
  );
}
