"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentProps, CSSProperties } from "react";

type Option<Value extends string> = {
  value: Value;
  label: string;
};

export function Dropdown<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const open = active !== null && options.length > 0;
  const highlighted = Math.min(active ?? selected, options.length - 1);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setActive(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  useEffect(() => {
    if (open)
      list.current?.children[highlighted]?.scrollIntoView?.({
        block: "nearest",
      });
  }, [highlighted, open]);

  function choose(index: number) {
    const option = options[index];
    if (option) onChange(option.value);
    setActive(null);
  }

  return (
    <div className="play-field play-dropdown" ref={root}>
      <span id={`${id}-label`}>{label}</span>
      <button
        type="button"
        className="play-input play-dropdown-trigger"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-controls={`${id}-options`}
        aria-expanded={open}
        aria-activedescendant={open ? `${id}-option-${highlighted}` : undefined}
        disabled={options.length === 0}
        onBlur={() => setActive(null)}
        onClick={() => setActive(open ? null : selected)}
        onKeyDown={(event) => {
          switch (event.key) {
            case "ArrowDown":
            case "ArrowUp": {
              event.preventDefault();
              const direction = event.key === "ArrowDown" ? 1 : -1;
              setActive(
                open
                  ? Math.max(
                      0,
                      Math.min(highlighted + direction, options.length - 1),
                    )
                  : selected,
              );
              break;
            }
            case "Home":
            case "End":
              event.preventDefault();
              setActive(event.key === "Home" ? 0 : options.length - 1);
              break;
            case "Enter":
            case " ":
              event.preventDefault();
              if (open) choose(highlighted);
              else setActive(selected);
              break;
            case "Escape":
              if (open) {
                event.preventDefault();
                event.stopPropagation();
                setActive(null);
              }
              break;
            default:
              if (
                event.key.length === 1 &&
                !event.altKey &&
                !event.ctrlKey &&
                !event.metaKey
              ) {
                const firstMatch = options.findIndex((option) =>
                  option.label
                    .toLowerCase()
                    .startsWith(event.key.toLowerCase()),
                );
                if (firstMatch !== -1) setActive(firstMatch);
              }
          }
        }}
      >
        <span>{options[selected]?.label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div
        className="play-dropdown-options"
        id={`${id}-options`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        hidden={!open}
        ref={list}
      >
        {options.map((option, index) => (
          <div
            key={option.value}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={index === selected}
            data-highlighted={index === highlighted}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            <span>{option.label}</span>
            {index === selected && <Check size={15} aria-hidden="true" />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Slider({
  label,
  max,
  value,
  onChange,
}: {
  label: string;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input
        className="play-slider"
        type="range"
        min={0}
        max={max}
        value={value}
        aria-valuetext={`${value} of ${max}`}
        disabled={max === 0}
        style={
          { "--progress": `${max ? (value / max) * 100 : 0}%` } as CSSProperties
        }
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

type InputProps = Omit<ComponentProps<"input">, "className" | "type"> & {
  label: string;
};

export function TextField({ label, ...props }: InputProps) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input className="play-input" type="text" {...props} />
    </label>
  );
}

export function TextAreaField({
  label,
  ...props
}: Omit<ComponentProps<"textarea">, "className"> & { label: string }) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <textarea rows={3} className="play-input play-json-input" {...props} />
    </label>
  );
}

export function FileField({ label, ...props }: InputProps) {
  return (
    <label className="play-field">
      <span>{label}</span>
      <input className="play-input play-file" type="file" {...props} />
    </label>
  );
}

export function CheckboxField({ label, ...props }: InputProps) {
  return (
    <label className="play-checkbox">
      <input type="checkbox" {...props} />
      <span className="play-checkbox-mark" aria-hidden="true">
        <Check size={13} strokeWidth={2.5} />
      </span>
      <span>{label}</span>
    </label>
  );
}
