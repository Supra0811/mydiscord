export type AccentId = 'violet' | 'cyan' | 'magenta' | 'amber';

export type AccentPreset = {
  id: AccentId;
  label: string;
  hex: string;
  foreground: string;
};

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: 'violet', label: 'Violeta', hex: '#8b5cf6', foreground: '#07070b' },
  { id: 'cyan', label: 'Ciano', hex: '#22d3ee', foreground: '#07070b' },
  { id: 'magenta', label: 'Magenta', hex: '#e879f9', foreground: '#07070b' },
  { id: 'amber', label: 'Âmbar', hex: '#fbbf24', foreground: '#07070b' },
];

export const DEFAULT_ACCENT_HEX = ACCENT_PRESETS[0].hex;

const LEGACY_ACCENTS: Record<string, AccentId> = {
  '#5865f2': 'violet',
  '#23a559': 'cyan',
  '#eb459e': 'magenta',
  '#f0a020': 'amber',
};

function findById(id: AccentId): AccentPreset {
  return ACCENT_PRESETS.find(preset => preset.id === id) ?? ACCENT_PRESETS[0];
}

export function migrateAccent(stored: string | null | undefined): AccentPreset {
  const value = (stored ?? '').trim().toLowerCase();
  if (!value) return ACCENT_PRESETS[0];

  const current = ACCENT_PRESETS.find(preset => preset.hex === value);
  if (current) return current;

  const legacyId = LEGACY_ACCENTS[value];
  if (legacyId) return findById(legacyId);

  return ACCENT_PRESETS[0];
}

export function applyAccent(preset: AccentPreset, root?: HTMLElement): void {
  const target = root ?? document.documentElement;
  target.style.setProperty('--accent-user', preset.hex);
  target.style.setProperty('--accent-user-foreground', preset.foreground);
}
