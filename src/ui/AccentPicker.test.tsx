import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ACCENT_PRESETS } from '../lib/theme';
import { AccentPicker } from './AccentPicker';

describe('AccentPicker', () => {
  it('renders every preset and reports the chosen one', async () => {
    const onChange = vi.fn();
    render(<AccentPicker value={ACCENT_PRESETS[0].hex} onChange={onChange} />);

    expect(screen.getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: /ciano/i }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: /violeta/i }).getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(screen.getByRole('button', { name: /ciano/i }));
    expect(onChange).toHaveBeenCalledWith(ACCENT_PRESETS[1].hex);
  });
});
