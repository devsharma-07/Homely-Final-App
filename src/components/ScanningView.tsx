import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { timeLeftLabel } from "../scanTiming";

const SCANNING_MESSAGES = ["Reading your photo…", "Spotting groceries…", "Estimating expiry dates…"];
// The bar never quite fills before the answer arrives, so it doesn't look finished while still waiting.
const MAX_PROGRESS_BEFORE_DONE = 0.95;
const TICK_MS = 250;

interface ScanningViewProps {
  photoUrl: string | null;
  messages?: string[];
  photoCount?: number;
  /** How long the scan will probably take, for the progress bar and "About N seconds left". */
  estimateSeconds: number;
}

/** The photo with a sweeping scan line, rotating status messages, and a countdown while the scan runs. */
export function ScanningView({ photoUrl, messages = SCANNING_MESSAGES, photoCount = 1, estimateSeconds }: ScanningViewProps) {
  const [messageIndex, setMessageIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setMessageIndex((index) => (index + 1) % messages.length), 1800);
    return () => clearInterval(timer);
  }, [messages.length]);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => setElapsedSeconds((Date.now() - startedAt) / 1000), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const progress = Math.min(elapsedSeconds / estimateSeconds, MAX_PROGRESS_BEFORE_DONE);
  const overdue = elapsedSeconds >= estimateSeconds;

  return (
    <div className="scanning-stage" aria-live="polite">
      <div className="scan-preview">
        {photoUrl && <img src={photoUrl} alt="Your photo being scanned" />}
        {photoCount > 1 && <span className="scan-preview-count">+{photoCount - 1} more</span>}
        <motion.div
          className="scan-line"
          animate={{ top: ["0%", "100%", "0%"] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
      <AnimatePresence mode="wait">
        <motion.p
          key={messageIndex}
          className="scanning-message"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
        >
          {messages[messageIndex % messages.length]}
        </motion.p>
      </AnimatePresence>
      <div className="scan-progress">
        <div
          className={`scan-progress-track ${overdue ? "is-overdue" : ""}`}
          role="progressbar"
          aria-label="Scan progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div className="scan-progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        {/* Updates every quarter second, so it's left out of the live announcements to avoid a flood. */}
        <p className="scan-progress-label" aria-live="off">
          {timeLeftLabel(estimateSeconds, elapsedSeconds)}
        </p>
      </div>
    </div>
  );
}
