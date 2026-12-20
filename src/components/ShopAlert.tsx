import { motion } from "motion/react";
import { Icon } from "./Icon";

interface ShopAlertProps {
  remaining: number;
  onOpenList: () => void;
  onSnooze: () => void;
}

/** The in-app "time for a grocery run" notification. */
export function ShopAlert({ remaining, onOpenList, onSnooze }: ShopAlertProps) {
  return (
    <motion.div className="shop-alert" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
      <span className="shop-alert-icon">
        <Icon name="cart" size={20} />
      </span>
      <div className="shop-alert-text">
        <strong>Time for a grocery run</strong>
        <span>
          {remaining} things are running low or needed for meals you make. Your list is ready.
        </span>
      </div>
      <div className="shop-alert-actions">
        <button className="btn btn-primary btn-small" onClick={onOpenList}>
          See grocery list
        </button>
        <button className="btn btn-ghost btn-small" onClick={onSnooze}>
          Not now
        </button>
      </div>
    </motion.div>
  );
}
