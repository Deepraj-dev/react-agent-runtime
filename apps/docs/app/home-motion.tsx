"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export function Reveal({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      {...(className ? { className } : {})}
      initial={false}
      whileInView={{ y: 0, opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: reducedMotion ? 0 : 0.42 }}
      {...(reducedMotion ? {} : { style: { y: 14, opacity: 0.92 } })}
    >
      {children}
    </motion.div>
  );
}
