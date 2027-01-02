import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { XIcon } from 'lucide-react';
import {
  filterSkillTagSuggestions,
  formatSkillCommand,
  type SkillTagOption,
} from '@/lib/skill-tag-helpers';
import { cn } from '@/lib/utils';

export type { SkillTagOption };

export interface SkillTagInputProps {
  readonly id?: string;
  readonly options: readonly SkillTagOption[];
  readonly labelLookup?: readonly SkillTagOption[];
  readonly selectedValues: readonly string[];
  readonly onChange: (nextValues: string[]) => void;
  readonly placeholder?: string;
  readonly emptyMessage?: string;
  readonly allSelectedMessage?: string;
  readonly maxSelected?: number;
  readonly disabled?: boolean;
}

export function SkillTagInput({
  id,
  options,
  labelLookup,
  selectedValues,
  onChange,
  placeholder = '/skills untuk menambahkan',
  emptyMessage = 'Perintah skill tidak ditemukan.',
  allSelectedMessage = 'Semua skill aktif sudah dipilih.',
  maxSelected = 5,
  disabled = false,
}: SkillTagInputProps) {
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [armedRemoveIndex, setArmedRemoveIndex] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const lookupMap = useMemo(() => {
    const map = new Map<string, SkillTagOption>();
    for (const option of labelLookup ?? options) {
      map.set(option.value, option);
    }
    for (const option of options) {
      map.set(option.value, option);
    }
    return map;
  }, [labelLookup, options]);

  const hasQuery = query.trim() !== '';
  const displayQuery = hasQuery ? query : lastQuery;
  const suggestions = useMemo(
    () => filterSkillTagSuggestions(options, selectedValues, query),
    [options, query, selectedValues],
  );
  const displaySuggestions = useMemo(
    () => (hasQuery ? suggestions : filterSkillTagSuggestions(options, selectedValues, lastQuery)),
    [hasQuery, lastQuery, options, selectedValues, suggestions],
  );

  const isAllActiveSelected =
    options.length > 0 && options.every((option) => selectedValues.includes(option.value));
  const isLimitReached = selectedValues.length >= maxSelected;
  const clampedActiveIndex =
    suggestions.length === 0 ? -1 : Math.min(activeIndex, suggestions.length - 1);
  const showDropdown = isOpen && hasQuery && !disabled && !isLimitReached;
  const activeOption =
    showDropdown && clampedActiveIndex >= 0 ? suggestions[clampedActiveIndex] : undefined;

  const addValue = (option: SkillTagOption) => {
    if (disabled || isLimitReached || selectedValues.includes(option.value)) return;
    const command = formatSkillCommand(option);
    const next = [...selectedValues, option.value];
    onChange(next);
    setQuery('');
    setIsOpen(false);
    setActiveIndex(0);
    setArmedRemoveIndex(null);
    setAnnouncement(`Skill ${command} ditambahkan. Total ${next.length} dari ${maxSelected}.`);
    if (next.length < maxSelected) {
      inputRef.current?.focus();
    }
  };

  const removeAt = (index: number) => {
    const value = selectedValues[index];
    if (value === undefined) return;
    const option = lookupMap.get(value);
    const command = option !== undefined ? formatSkillCommand(option) : value;
    const next = selectedValues.filter((_, idx) => idx !== index);
    onChange(next);
    setArmedRemoveIndex(null);
    setActiveIndex(0);
    setAnnouncement(`Skill ${command} dihapus.`);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (!hasQuery || suggestions.length === 0) return;
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
        return;
      }
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      if (!hasQuery || suggestions.length === 0) return;
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      return;
    }

    if (event.key === 'Enter') {
      if (activeOption !== undefined) {
        event.preventDefault();
        addValue(activeOption);
      } else if (showDropdown) {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (isOpen || armedRemoveIndex !== null) {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setArmedRemoveIndex(null);
      }
      return;
    }

    if (event.key === 'Backspace' && query === '' && selectedValues.length > 0) {
      event.preventDefault();
      const lastIndex = selectedValues.length - 1;
      if (armedRemoveIndex === lastIndex) {
        removeAt(lastIndex);
      } else {
        setArmedRemoveIndex(lastIndex);
      }
      return;
    }

    if (armedRemoveIndex !== null) {
      setArmedRemoveIndex(null);
    }
  };

  return (
    <div className="relative">
      <div
        onClick={() => {
          if (!disabled && !isLimitReached) {
            inputRef.current?.focus();
          }
        }}
        className={cn(
          'flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 motion-reduce:transition-none sm:min-h-9',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-text',
        )}
      >
        {selectedValues.map((value, index) => {
          const option = lookupMap.get(value);
          const command = option !== undefined ? formatSkillCommand(option) : value;
          const isArmed = armedRemoveIndex === index;
          return (
            <span
              key={value}
              className={cn(
                'inline-flex max-w-full items-center gap-1 rounded-md border py-0.5 pr-1 pl-2 font-mono text-xs font-medium transition-colors',
                isArmed
                  ? 'border-destructive-border bg-destructive-soft text-destructive-soft-foreground'
                  : 'border-primary/25 bg-primary/10 text-primary',
              )}
            >
              <span className="max-w-40 truncate">{command}</span>
              <button
                type="button"
                disabled={disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.stopPropagation();
                  removeAt(index);
                }}
                aria-label={`Hapus ${command}`}
                className="relative inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-current/70 transition-colors after:absolute after:-inset-3 after:content-[''] hover:bg-destructive-soft hover:text-destructive-soft-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed sm:after:hidden"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          );
        })}

        {!isLimitReached && (
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            value={query}
            disabled={disabled}
            autoComplete="off"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeOption !== undefined ? `${listboxId}-opt-${clampedActiveIndex}` : undefined
            }
            placeholder={selectedValues.length === 0 ? placeholder : '/skills...'}
            onBlur={() => {
              setIsOpen(false);
              setArmedRemoveIndex(null);
            }}
            onChange={(event) => {
              const nextQuery = event.target.value;
              setQuery(nextQuery);
              if (nextQuery.trim() !== '') {
                setLastQuery(nextQuery);
              }
              setActiveIndex(0);
              setArmedRemoveIndex(null);
              setIsOpen(nextQuery.trim() !== '');
            }}
            onKeyDown={handleKeyDown}
            className="min-w-28 flex-1 bg-transparent py-0.5 text-base text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed sm:text-sm"
          />
        )}
      </div>

      <div
        aria-hidden={!showDropdown}
        className={cn(
          'absolute top-full left-0 z-50 mt-1.5 grid w-full transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          showDropdown
            ? 'grid-rows-[1fr] opacity-100'
            : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )}
      >
        <div inert={!showDropdown} className="min-h-0 overflow-hidden">
          <ul
            id={listboxId}
            role="listbox"
            className="max-h-52 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {displaySuggestions.length === 0 ? (
              <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                {displayQuery.trim() === '/' && isAllActiveSelected
                  ? allSelectedMessage
                  : emptyMessage}
              </li>
            ) : (
              displaySuggestions.map((option, index) => {
                const isActive = index === clampedActiveIndex;
                const command = formatSkillCommand(option);
                return (
                  <li
                    key={option.value}
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      addValue(option);
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(
                      'flex min-h-11 cursor-pointer flex-col rounded-md px-2.5 py-1.5 text-left transition-colors duration-150 motion-reduce:transition-none sm:min-h-8',
                      isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-accent/60',
                    )}
                  >
                    <span className="font-mono text-sm font-medium">{command}</span>
                    <span className="line-clamp-1 text-xs text-muted-foreground">
                      {option.label}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
