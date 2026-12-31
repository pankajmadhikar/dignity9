import { useId, useState, type Ref } from 'react';
import { TextInput } from '@/components/ui';
import { useCatalogue, type Catalogue } from '@/features/analytics/CatalogueEditor';

type Kind = Catalogue['entries'][number]['kind'];

export function CatalogueInput({ kind, label, value, onChange, onCommit, onSelect, inputRef, maxLength = 160, disabled }: {
  kind: Kind;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit?: (value: string) => void;
  onSelect?: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  maxLength?: number;
  disabled?: boolean;
}) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = value.trim();
  const catalogue = useCatalogue(!disabled);
  const searching = focused && !dismissed && !disabled;
  const term = typed.toLowerCase();
  const options = searching
    ? (catalogue.data?.entries ?? []).filter((entry) => entry.kind === kind && entry.label.toLowerCase().includes(term)).slice(0, 12)
    : [];
  const open = options.length > 0;

  function choose(text: string, selected: boolean) {
    if (selected && onSelect) onSelect(text);
    else onChange(text);
    onCommit?.(text);
    setDismissed(true);
    setActive(-1);
  }

  return (
    <div className="relative min-w-0">
      <TextInput
        ref={inputRef}
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        onFocus={() => { setFocused(true); setDismissed(false); }}
        onBlur={() => { setFocused(false); setActive(-1); }}
        onChange={(event) => { setActive(-1); setDismissed(false); onChange(event.target.value); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && searching) {
            event.preventDefault();
            event.stopPropagation();
            setDismissed(true);
            setActive(-1);
          } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && open) {
            event.preventDefault();
            const index = event.key === 'ArrowDown' ? Math.min(active + 1, options.length - 1) : Math.max(active - 1, 0);
            setActive(index);
            document.getElementById(`${listId}-${index}`)?.scrollIntoView?.({ block: 'nearest' });
          } else if (event.key === 'Enter' && (options[active] || (onCommit && typed))) {
            event.preventDefault();
            const option = options[active];
            choose(option?.label ?? typed, Boolean(option));
          }
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-line bg-white shadow-card">
          {options.map(({ label: option }, index) => (
            <li key={option} id={`${listId}-${index}`} role="option" aria-selected={active === index}
              className={`cursor-pointer break-words px-3 py-2 text-sm hover:bg-teal-soft ${active === index ? 'bg-teal-soft' : ''}`}
              onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option, true)}>{option}</li>
          ))}
        </ul>
      )}
      {searching && (
        <span role="status" className={catalogue.isError ? 'text-xs text-slate-600' : 'sr-only'}>
          {catalogue.isError ? 'Suggestions unavailable. You can still enter text.' : catalogue.isPending ? 'Loading suggestions…' : `${options.length} suggestions`}
        </span>
      )}
    </div>
  );
}
