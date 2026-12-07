import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

type Tag = 'p' | 'h1' | 'h2' | 'h3' | 'span' | 'div';

export interface BlurRevealProps {
  children: string;
  className?: string;
  delay?: number;
  duration?: number;
  as?: Tag;
  id?: string;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.02, delayChildren: 0 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, filter: 'blur(12px)', y: 10 },
  visible: {
    opacity: 1,
    filter: 'blur(0px)',
    y: 0,
    transition: { duration: 0.3 },
  },
};

export function BlurReveal({ children, className, delay = 0, duration = 0.3, as = 'p', id }: BlurRevealProps) {
  const reduced = useReducedMotion();
  const Tag = as;

  if (reduced) {
    return <Tag className={cn(className)} id={id}>{children}</Tag>;
  }

  return (
    <Tag className={cn(className)} id={id}>
      <span className="sr-only">{children}</span>
      <motion.span
        aria-hidden="true"
        className="inline"
        initial="hidden"
        animate="visible"
        transition={{ delay }}
        variants={containerVariants}
      >
        {children.split(' ').map((word, wordIndex, words) => (
          <span key={`word-${wordIndex}`} className="inline-block whitespace-nowrap">
            {Array.from(word).map((char, charIndex) => (
              <motion.span
                key={`char-${wordIndex}-${charIndex}`}
                className="inline-block"
                variants={itemVariants}
                transition={{ duration }}
              >
                {char}
              </motion.span>
            ))}
            {wordIndex < words.length - 1 && (
              <motion.span className="inline-block" variants={itemVariants}>
                &nbsp;
              </motion.span>
            )}
          </span>
        ))}
      </motion.span>
    </Tag>
  );
}

export default BlurReveal;
