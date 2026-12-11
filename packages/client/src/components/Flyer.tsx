import type { ReactNode } from 'react';
import { motion } from 'motion/react';

interface Props {
  /** The card id. Each card id is on the table at most once, so it doubles as a shared layout id. */
  id: number;
  className?: string;
  children: ReactNode;
}

/**
 * Wraps a card on the table. When the same card shows up somewhere else (hand → bank, a set
 * changing owner, an action going to the discard pile), Motion animates it from its old spot to
 * its new one. Cards that appear from nowhere (draws, opponents' plays) pop in.
 */
export function Flyer({ id, className, children }: Props) {
  return (
    <motion.div layout layoutId={`card-${id}`} className={className} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }}>
      {children}
    </motion.div>
  );
}
