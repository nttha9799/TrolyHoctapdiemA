"use client";

import * as React from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options?: SelectOption[];
  onValueChange?: (value: string) => void;
}

function extractNodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function collectOptions(children: React.ReactNode): SelectOption[] {
  const result: SelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (
      !React.isValidElement<{
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: React.ReactNode;
      }>(child)
    ) {
      return;
    }
    if (child.type === "option") {
      const label = extractNodeText(child.props.children).trim();
      const value =
        child.props.value !== undefined ? String(child.props.value) : label;
      result.push({
        value,
        label: label || value,
        disabled: child.props.disabled,
      });
    } else if (child.props.children) {
      result.push(...collectOptions(child.props.children));
    }
  });
  return result;
}

function normalizeVietnameseText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      children,
      options,
      value,
      defaultValue,
      disabled,
      id,
      name,
      onChange,
      onValueChange,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
    },
    ref
  ) => {
    const resolvedOptions = React.useMemo(
      () => options ?? collectOptions(children),
      [options, children]
    );

    const [internalValue, setInternalValue] = React.useState<string>(() =>
      defaultValue !== undefined
        ? String(defaultValue)
        : (resolvedOptions[0]?.value ?? "")
    );
    const [open, setOpen] = React.useState(false);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [highlightedIndex, setHighlightedIndex] = React.useState(0);

    const containerRef = React.useRef<HTMLDivElement | null>(null);
    const triggerRef = React.useRef<HTMLButtonElement | null>(null);
    const searchInputRef = React.useRef<HTMLInputElement | null>(null);
    const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
    const listboxId = React.useId();

    React.useImperativeHandle(
      ref,
      () => triggerRef.current as unknown as HTMLSelectElement,
      []
    );

    const effectiveValue = value !== undefined ? String(value) : internalValue;
    const selectedOption =
      resolvedOptions.find((opt) => opt.value === effectiveValue) ??
      resolvedOptions[0];
    const selectedLabel = selectedOption?.label ?? "";

    const filteredOptions = React.useMemo(() => {
      const normalizedQuery = normalizeVietnameseText(searchQuery);
      if (!normalizedQuery) return resolvedOptions;
      return resolvedOptions.filter((opt) =>
        normalizeVietnameseText(opt.label).includes(normalizedQuery)
      );
    }, [resolvedOptions, searchQuery]);

    // Close on outside click/tap
    React.useEffect(() => {
      if (!open) return;
      const handlePointerDown = (e: PointerEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(e.target as Node)
        ) {
          setOpen(false);
        }
      };
      document.addEventListener("pointerdown", handlePointerDown);
      return () => document.removeEventListener("pointerdown", handlePointerDown);
    }, [open]);

    // Close if disabled becomes true while open
    React.useEffect(() => {
      if (disabled && open) {
        setOpen(false);
      }
    }, [disabled, open]);

    const prevOpenRef = React.useRef(false);

    // Focus search input only on open transition (false -> true)
    React.useEffect(() => {
      const wasOpen = prevOpenRef.current;
      prevOpenRef.current = open;

      if (!open) {
        if (wasOpen) {
          setSearchQuery("");
        }
        return;
      }

      if (!wasOpen) {
        const selectedIdx = resolvedOptions.findIndex(
          (opt) => opt.value === effectiveValue && !opt.disabled
        );
        const firstEnabledIdx = resolvedOptions.findIndex((opt) => !opt.disabled);
        setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : Math.max(0, firstEnabledIdx));

        const showSearch = resolvedOptions.length >= 8;
        const isFinePointer =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(pointer: fine)").matches;
        if (showSearch && isFinePointer) {
          const rafId = window.requestAnimationFrame(() => {
            searchInputRef.current?.focus();
          });
          return () => window.cancelAnimationFrame(rafId);
        }
      }
    }, [open, resolvedOptions, effectiveValue]);

    const prevSearchRef = React.useRef("");

    // Reset highlighted index only when search query changes
    React.useEffect(() => {
      if (!open) {
        prevSearchRef.current = "";
        return;
      }
      if (prevSearchRef.current !== searchQuery) {
        prevSearchRef.current = searchQuery;
        const firstEnabledIdx = filteredOptions.findIndex((opt) => !opt.disabled);
        setHighlightedIndex(firstEnabledIdx >= 0 ? firstEnabledIdx : 0);
      }
    }, [searchQuery, filteredOptions, open]);

    // Scroll highlighted option into view
    React.useEffect(() => {
      if (!open) return;
      const target = optionRefs.current[highlightedIndex];
      target?.scrollIntoView({ block: "nearest" });
    }, [highlightedIndex, open]);

    const commitValue = (nextValue: string) => {
      if (value === undefined) {
        setInternalValue(nextValue);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: nextValue, name: name ?? "" },
          currentTarget: { value: nextValue, name: name ?? "" },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      onValueChange?.(nextValue);
      setOpen(false);
      triggerRef.current?.focus();
    };

    const moveHighlight = (direction: 1 | -1) => {
      if (filteredOptions.length === 0) return;
      let cursor = highlightedIndex;
      for (let i = 0; i < filteredOptions.length; i += 1) {
        cursor = (cursor + direction + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[cursor]?.disabled) {
          setHighlightedIndex(cursor);
          return;
        }
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!open) {
          setOpen(true);
        } else {
          moveHighlight(1);
        }
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!open) {
          setOpen(true);
        } else {
          moveHighlight(-1);
        }
        return;
      }
      if (e.key === "Enter" && open) {
        e.preventDefault();
        const opt = filteredOptions[highlightedIndex];
        if (opt && !opt.disabled) {
          commitValue(opt.value);
        }
        return;
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    return (
      <div
        ref={containerRef}
        className="relative w-full"
        onKeyDown={handleKeyDown}
      >
        {name && <input type="hidden" name={name} value={effectiveValue} />}

        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              setOpen((prev) => !prev);
            }
          }}
          className={cn(
            "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-input bg-card px-3.5 py-2 text-base lg:text-[15px] text-foreground shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
            open && "border-primary/60 ring-2 ring-ring ring-offset-1 ring-offset-background",
            className
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left">
            {selectedLabel || "Chọn..."}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-180 text-primary"
            )}
          />
        </button>

        {open && (
          <div
            className="absolute left-0 right-0 top-full z-50 mt-1.5 w-full min-w-[220px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl"
          >
            {/* Search Input (shown only for longer lists to avoid popping mobile keyboard unnecessarily) */}
            {resolvedOptions.length >= 8 && (
            <div className="border-b border-border p-2">
              <div className="relative flex items-center">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 h-4 w-4 text-muted-foreground"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm theo từ khóa..."
                  aria-label="Tìm kiếm lựa chọn"
                  className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-8 text-[14px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Xóa từ khóa"
                    className="absolute right-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            )}

            {/* Option List */}
            <div
              id={listboxId}
              role="listbox"
              className="max-h-60 overflow-y-auto p-1.5"
            >
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-center text-[14px] text-muted-foreground">
                  Không tìm thấy kết quả phù hợp.
                </p>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === effectiveValue;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      onClick={() => {
                        if (!opt.disabled) commitValue(opt.value);
                      }}
                      className={cn(
                        "flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[14px] transition-colors disabled:cursor-not-allowed disabled:opacity-45",
                        isSelected
                          ? "bg-primary/15 font-semibold text-primary"
                          : isHighlighted
                            ? "bg-muted text-foreground"
                            : "text-foreground hover:bg-muted/70"
                      )}
                    >
                      <span className="min-w-0 flex-1 break-words">{opt.label}</span>
                      {isSelected && (
                        <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
Select.displayName = "Select";
