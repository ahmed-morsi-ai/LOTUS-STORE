import type { InputHTMLAttributes } from "react";

type TextFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "aria-describedby" | "aria-invalid" | "id"
> & {
  describedBy?: string;
  error?: string;
  hint?: string;
  id: string;
  label: string;
};

export function TextField({
  describedBy,
  error,
  hint,
  id,
  label,
  ...inputProps
}: TextFieldProps) {
  const descriptions = [
    describedBy,
    hint ? `${id}-hint` : undefined,
    error ? `${id}-error` : undefined,
  ]
    .filter((description): description is string => description !== undefined)
    .join(" ");

  return (
    <div className="text-field">
      <label className="text-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        className="text-field__control"
        id={id}
        aria-describedby={descriptions || undefined}
        aria-invalid={error ? true : undefined}
        {...inputProps}
      />
      {hint ? (
        <p className="text-field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="text-field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
