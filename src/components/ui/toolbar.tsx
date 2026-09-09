import type { ReactNode } from "react";

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex gap-2 items-center flex-wrap mb-3">{children}</div>;
}

export function SearchInput({
  placeholder,
  value,
  onChange,
}: {
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <input
      className="input w-auto min-w-[240px] max-w-full"
      placeholder={placeholder}
      value={value}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    />
  );
}

export function FilterSelect({
  options,
  value,
  onChange,
  label,
}: {
  options: string[];
  value?: string;
  onChange?: (value: string) => void;
  label?: string;
}) {
  return (
    <select
      className="select w-auto"
      aria-label={label}
      value={value}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    >
      {options.map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
}
