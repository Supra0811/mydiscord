import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface LabelInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  label: string;
  containerClassName?: string;
  className?: string;
}

export function LabelInput({
  label,
  containerClassName,
  className,
  type = 'text',
  placeholder = ' ',
  id,
  ...props
}: LabelInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  const resolvedType = isPassword && visible ? 'text' : type;

  return (
    <div className={cn('labelInput group relative w-full', containerClassName)}>
      <input
        {...props}
        id={inputId}
        type={resolvedType}
        placeholder={placeholder}
        className={cn(
          'labelInputField peer h-12 w-full rounded-xl border border-white/10 bg-[rgba(10,10,18,0.55)] px-3.5 pt-1 text-sm text-[var(--foreground)] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-transparent',
          'focus:border-[color-mix(in_oklab,var(--accent-user),transparent_35%)] focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent-user),transparent_78%)]',
          isPassword && 'pr-11',
          className,
        )}
      />
      <label
        htmlFor={inputId}
        className={cn(
          'pointer-events-none absolute left-3 top-0 -translate-y-1/2 bg-[#0b0b12] px-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-200',
          'peer-focus:text-[var(--accent-user)]',
        )}
      >
        {label}
      </label>
      {isPassword && (
        <button
          type="button"
          onClick={() => setVisible(value => !value)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-user)]"
        >
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

export default LabelInput;
