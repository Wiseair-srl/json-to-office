import * as React from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export interface ComboboxOption {
  value: string;
  label: string;
  /** A second, quieter line under the label; also searched. */
  description?: string;
}

export interface ComboboxGroup {
  /** Shown above the group's options; omit for options with no heading. */
  label?: React.ReactNode;
  options: ComboboxOption[];
}

/** Lowercase, without accents: "Économie" matches "econ". */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function matches(option: ComboboxOption, query: string): boolean {
  if (!query) return true;
  const haystack = normalize(`${option.label} ${option.description ?? ''}`);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/**
 * A select whose options can be searched: a trigger like a select's, opening
 * a list with a search field above it. Arrow keys move through the options
 * that match, Enter picks one, Escape closes.
 */
export const Combobox = React.forwardRef<
  HTMLButtonElement,
  {
    groups: ComboboxGroup[];
    value?: string;
    onValueChange: (value: string) => void;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyText?: string;
    className?: string;
    disabled?: boolean;
    id?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }
>(
  (
    {
      groups,
      value,
      onValueChange,
      placeholder = 'Select…',
      searchPlaceholder = 'Search…',
      emptyText = 'No matches',
      className,
      disabled,
      ...aria
    },
    ref
  ) => {
    const listId = React.useId();
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [active, setActive] = React.useState(0);
    const listRef = React.useRef<HTMLDivElement>(null);

    const filtered = React.useMemo(
      () =>
        groups
          .map((group) => ({
            ...group,
            options: group.options.filter((o) => matches(o, query)),
          }))
          .filter((group) => group.options.length > 0),
      [groups, query]
    );
    const flat = React.useMemo(
      () => filtered.flatMap((group) => group.options),
      [filtered]
    );
    const selected = React.useMemo(
      () => groups.flatMap((g) => g.options).find((o) => o.value === value),
      [groups, value]
    );

    // Opening starts on the selected option; a new query starts at the top.
    React.useEffect(() => {
      if (!open) return;
      const index = flat.findIndex((o) => o.value === value);
      setActive(index >= 0 && !query ? index : 0);
    }, [open, query]);

    React.useEffect(() => {
      if (!open) return;
      listRef.current
        ?.querySelector(`[data-index="${active}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }, [active, open]);

    const pick = (option: ComboboxOption) => {
      onValueChange(option.value);
      setOpen(false);
      setQuery('');
    };

    const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (flat.length === 0) return;
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          setActive((i) => (i + 1) % flat.length);
          break;
        case 'ArrowUp':
          event.preventDefault();
          setActive((i) => (i - 1 + flat.length) % flat.length);
          break;
        case 'Home':
          event.preventDefault();
          setActive(0);
          break;
        case 'End':
          event.preventDefault();
          setActive(flat.length - 1);
          break;
        case 'Enter':
          event.preventDefault();
          if (flat[active]) pick(flat[active]);
          break;
      }
    };

    let index = -1;
    return (
      // Modal, so the list scrolls inside a dialog that locks scrolling.
      <Popover
        modal
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <PopoverTrigger asChild>
          <button
            ref={ref}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-haspopup="listbox"
            disabled={disabled}
            className={cn(
              'border-input ring-offset-background focus:ring-ring flex min-h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-sm border bg-background px-3 py-2 text-left text-sm shadow-xs focus:ring-1 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
              className
            )}
            {...aria}
          >
            <span
              className={cn(
                'min-w-0 truncate',
                !selected && 'text-muted-foreground'
              )}
            >
              {selected?.label ?? placeholder}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[var(--radix-popover-trigger-width)] p-0"
          onOpenAutoFocus={(event) => {
            // The search field takes focus, not the first option.
            event.preventDefault();
            (event.currentTarget as HTMLElement)
              .querySelector<HTMLInputElement>('input')
              ?.focus();
          }}
        >
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 shrink-0 opacity-50" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={
                flat[active] ? `${listId}-${active}` : undefined
              }
              className="placeholder:text-muted-foreground h-9 w-full bg-transparent text-sm outline-none"
            />
          </div>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            className="max-h-[300px] overflow-y-auto p-1"
          >
            {flat.length === 0 && (
              <p className="text-muted-foreground py-6 text-center text-sm">
                {emptyText}
              </p>
            )}
            {filtered.map((group, groupIndex) => (
              <div key={groupIndex} role="group">
                {group.label && (
                  <div className="px-2 py-1.5 text-sm font-semibold">
                    {group.label}
                  </div>
                )}
                {group.options.map((option) => {
                  index++;
                  const i = index;
                  const isSelected = option.value === value;
                  return (
                    <div
                      key={option.value}
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={isSelected}
                      onMouseMove={() => setActive(i)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pick(option)}
                      className={cn(
                        'relative flex w-full cursor-pointer items-center rounded-sm py-1.5 pr-8 pl-2 text-sm select-none',
                        group.label && 'pl-6',
                        i === active && 'bg-accent text-accent-foreground'
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="font-medium break-words">
                          {option.label}
                        </span>
                        {option.description && (
                          <span className="text-muted-foreground truncate text-xs">
                            {option.description}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check className="absolute right-2 h-4 w-4" />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    );
  }
);
Combobox.displayName = 'Combobox';
