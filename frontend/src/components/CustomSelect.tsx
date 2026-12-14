import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  tone:
    | 'confirmed'
    | 'unclear'
    | 'missing'
    | 'pending'
    | 'answered'
    | 'needs-review'
    | 'follow-up'
    | 'approved';
}

interface CustomSelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  ariaLabel: string;
  onChange: (next: T) => void;
}

const TONE_TRIGGER_STYLES: Record<SelectOption<string>['tone'], string> = {
  confirmed: 'bg-emerald-50/90 text-emerald-900 border-emerald-200 hover:bg-emerald-50',
  unclear: 'bg-amber-50/95 text-amber-950 border-amber-200 hover:bg-amber-50',
  missing: 'bg-rose-50/95 text-rose-900 border-rose-200 hover:bg-rose-50',
  pending: 'bg-[#F3DCE6]/65 text-[#5E4853] border-[#CFA6B8]/60 hover:bg-[#F3DCE6]',
  answered: 'bg-emerald-50/90 text-emerald-900 border-emerald-200 hover:bg-emerald-50',
  'needs-review': 'bg-amber-50/95 text-amber-950 border-amber-200 hover:bg-amber-50',
  'follow-up': 'bg-rose-50/95 text-rose-900 border-rose-200 hover:bg-rose-50',
  approved: 'bg-[#E8C4D4]/65 text-[#4A1D32] border-[#CFA6B8] hover:bg-[#E8C4D4]/85',
};

const TONE_DOT_STYLES: Record<SelectOption<string>['tone'], string> = {
  confirmed: 'bg-emerald-500',
  unclear: 'bg-amber-500',
  missing: 'bg-rose-500',
  pending: 'bg-[#9E7B8C]',
  answered: 'bg-emerald-500',
  'needs-review': 'bg-amber-500',
  'follow-up': 'bg-rose-500',
  approved: 'bg-[#7C3A58]',
};

export function CustomSelect<T extends string>({
  value,
  options,
  ariaLabel,
  onChange,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const activeOption = options.find((opt) => opt.value === value) ?? options[0];

  const closeMenu = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  useEffect(() => {
    if (!open) return;
    const selectedIndex = Math.max(
      0,
      options.findIndex((opt) => opt.value === value)
    );
    window.requestAnimationFrame(() => {
      optionRefs.current[selectedIndex]?.focus();
    });

    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, options, value]);

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const activeIndex = optionRefs.current.findIndex((el) => el === document.activeElement);
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const baseIndex =
        activeIndex < 0
          ? Math.max(0, options.findIndex((opt) => opt.value === value))
          : activeIndex;
      const nextIndex = (baseIndex + direction + options.length) % options.length;
      optionRefs.current[nextIndex]?.focus();
    } else if ((event.key === 'Home' || event.key === 'End') && open) {
      event.preventDefault();
      const targetIndex = event.key === 'Home' ? 0 : options.length - 1;
      optionRefs.current[targetIndex]?.focus();
    } else if (event.key === 'Tab' && open) {
      setOpen(false);
    }
  };

  return (
    <div
      ref={rootRef}
      onKeyDown={handleRootKeyDown}
      className={`relative inline-flex ${open ? 'z-50 custom-select-open' : 'z-10'}`}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={`${ariaLabel}: ${activeOption.label}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3A58] ${TONE_TRIGGER_STYLES[activeOption.tone]}`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${TONE_DOT_STYLES[activeOption.tone]}`}
          aria-hidden="true"
        />
        <span>{activeOption.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="custom-select-enter absolute right-0 top-[calc(100%+6px)] min-w-[180px] p-1.5 rounded-xl bg-white/95 backdrop-blur-xl border border-[#CFA6B8]/60 shadow-[0_14px_34px_rgba(124,58,88,0.14)] z-50"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(opt.value);
                  closeMenu(true);
                }}
                className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-[#F3DCE6]/70 ${
                  isSelected
                    ? 'bg-[#F3DCE6]/80 text-[#2A1C23] font-semibold'
                    : 'text-[#5E4853] hover:bg-[#FBF6F8] hover:text-[#2A1C23]'
                }`}
              >
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${TONE_DOT_STYLES[opt.tone]}`}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#7C3A58] shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
