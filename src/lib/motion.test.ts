import { describe, expect, it } from 'vitest';
import { fadeUp, modalIn } from './motion';

describe('fadeUp', () => {
  it('removes transform when reduced motion is on', () => {
    expect(fadeUp(true).hidden).not.toHaveProperty('y');
    expect(fadeUp(false).hidden).toHaveProperty('y');
  });
});

describe('modalIn', () => {
  it('keeps modals fade-only when reduced', () => {
    expect(modalIn(true).hidden).not.toHaveProperty('scale');
    expect(modalIn(false).hidden).toHaveProperty('scale');
  });
});
