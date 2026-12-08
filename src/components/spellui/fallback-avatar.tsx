import { cn } from '@/lib/utils';

export interface FallbackAvatarProps {
  name: string;
  size?: number | 'fill';
  className?: string;
}

function initialsFrom(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map(word => word.charAt(0).toUpperCase())
    .join('');
}

function hueFrom(name: string): number {
  let sum = 0;
  for (let index = 0; index < name.length; index += 1) {
    sum = (sum + name.charCodeAt(index) * (index + 7)) % 360;
  }
  return sum;
}

export function FallbackAvatar({ name, size = 32, className }: FallbackAvatarProps) {
  const hue = hueFrom(name);
  const initials = initialsFrom(name);
  const dimensions =
    size === 'fill'
      ? { width: '100%', height: '100%' }
      : { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };

  return (
    <span
      aria-hidden="true"
      className={cn('fallbackAvatar', className)}
      style={{
        ...dimensions,
        backgroundImage: `linear-gradient(135deg, hsl(${hue} 68% 58%), hsl(${(hue + 58) % 360} 74% 42%))`,
      }}
    >
      {initials}
    </span>
  );
}

export default FallbackAvatar;
