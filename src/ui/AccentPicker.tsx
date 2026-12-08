import { cn } from '@/lib/utils';
import { ACCENT_PRESETS } from '../lib/theme';

export interface AccentPickerProps {
  value: string;
  onChange: (hex: string) => void;
}

export function AccentPicker({ value, onChange }: AccentPickerProps) {
  return (
    <div className="accentChoices" role="group" aria-label="Cor de destaque">
      {ACCENT_PRESETS.map(preset => {
        const selected = value === preset.hex;
        return (
          <button
            key={preset.id}
            type="button"
            aria-label={preset.label}
            aria-pressed={selected}
            title={preset.hex}
            className={cn('accentChoice', selected && 'chosen')}
            style={{ backgroundColor: preset.hex }}
            onClick={() => onChange(preset.hex)}
          />
        );
      })}
    </div>
  );
}

export default AccentPicker;
