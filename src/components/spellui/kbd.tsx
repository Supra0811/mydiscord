import { cn } from '@/lib/utils';

const KEY_SYMBOLS: Record<string, string> = {
  command: '⌘',
  cmd: '⌘',
  control: '⌃',
  ctrl: '⌃',
  alt: '⌥',
  option: '⌥',
  space: '␣',
  arrowleft: '←',
  arrowdown: '↓',
  arrowup: '↑',
  arrowright: '→',
  esc: 'Esc',
};

export interface KbdProps {
  keys: string[];
  className?: string;
}

export function Kbd({ keys, className }: KbdProps) {
  return (
    <kbd className={cn('kbd', className)}>
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="kbdKey">
          {KEY_SYMBOLS[key.toLowerCase()] ?? key.toUpperCase()}
        </span>
      ))}
    </kbd>
  );
}

export default Kbd;
