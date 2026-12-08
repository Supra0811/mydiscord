import type { Variants } from 'motion/react';

export const MOTION = {
  ease: [0.2, 0.8, 0.2, 1] as [number, number, number, number],
  hover: 0.12,
  ui: 0.2,
  modal: 0.32,
};

export function fadeUp(reduced: boolean): Variants {
  return {
    hidden: reduced ? { opacity: 0 } : { opacity: 0, y: 8 },
    visible: {
      opacity: 1,
      ...(reduced ? {} : { y: 0 }),
      transition: { duration: MOTION.ui, ease: MOTION.ease },
    },
  };
}

export function modalIn(reduced: boolean): Variants {
  return {
    hidden: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 },
    visible: {
      opacity: 1,
      ...(reduced ? {} : { scale: 1 }),
      transition: { duration: MOTION.modal, ease: MOTION.ease },
    },
  };
}
