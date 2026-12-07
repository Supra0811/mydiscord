import { describe, expect, it } from 'vitest';
import { ACCENT_PRESETS, DEFAULT_ACCENT_HEX, applyAccent, migrateAccent } from './theme';

describe('migrateAccent', () => {
  it.each([
    ['#5865f2', 'violet'],
    ['#23a559', 'cyan'],
    ['#eb459e', 'magenta'],
    ['#f0a020', 'amber'],
    ['#8B5CF6', 'violet'],
    ['#22d3ee', 'cyan'],
  ])('maps %s to %s', (stored, id) => {
    expect(migrateAccent(stored).id).toBe(id);
  });
  it('falls back to the default for null, empty and junk', () => {
    expect(migrateAccent(null).hex).toBe(DEFAULT_ACCENT_HEX);
    expect(migrateAccent('').hex).toBe(DEFAULT_ACCENT_HEX);
    expect(migrateAccent('nonsense').hex).toBe(DEFAULT_ACCENT_HEX);
  });
});

describe('applyAccent', () => {
  it('writes the user accent variables, not shadcn --accent', () => {
    const root = document.createElement('div');
    applyAccent(ACCENT_PRESETS[1], root);
    expect(root.style.getPropertyValue('--accent-user')).toBe(ACCENT_PRESETS[1].hex);
    expect(root.style.getPropertyValue('--accent-user-foreground')).toBe(ACCENT_PRESETS[1].foreground);
    expect(root.style.getPropertyValue('--accent')).toBe('');
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('');
  });
});
