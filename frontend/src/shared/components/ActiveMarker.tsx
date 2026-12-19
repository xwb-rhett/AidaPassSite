import { motion, useReducedMotion } from "motion/react";

// A single line moves between the active options in each navigation group.
export function ActiveMarker({ group }: { group: string }) {
  const still = useReducedMotion();
  return (
    <motion.span
      className="ap-marker"
      aria-hidden="true"
      initial={false}
      layoutId={still ? undefined : group}
      transition={
        still
          ? { duration: 0 }
          : { type: "spring", stiffness: 515, damping: 40, mass: 0.86 }
      }
    />
  );
}
