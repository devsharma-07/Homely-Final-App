import type { FoodIconChoice } from "../foodIcons";

/** A food or dish icon in a softly tinted square. Decorative: the name beside it says what it is. */
export function FoodIcon({ choice, size = 18, className = "food-icon-box" }: { choice: FoodIconChoice; size?: number; className?: string }) {
  const { icon: IconShape, tone } = choice;
  return (
    <span className={`food-icon tone-${tone} ${className}`} aria-hidden="true">
      <IconShape size={size} strokeWidth={1.75} />
    </span>
  );
}
