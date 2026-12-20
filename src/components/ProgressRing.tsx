import { motion } from "motion/react";
import type { ReactNode } from "react";

interface ProgressRingProps {
  /** 0 to 1; values past 1 show a full ring. */
  progress: number;
  size: number;
  stroke: number;
  tone?: "met" | "under" | "over" | "neutral";
  children?: ReactNode;
  label?: string;
}

/** A circular progress indicator, like the rings around days in the Homely wireframe. */
export function ProgressRing({ progress, size, stroke, tone = "neutral", children, label }: ProgressRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.min(Math.max(progress, 0), 1);
  return (
    <div className={`progress-ring progress-ring-${tone}`} style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="progress-ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <motion.circle
          className="progress-ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - filled) }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <div className="progress-ring-center">{children}</div>}
    </div>
  );
}
