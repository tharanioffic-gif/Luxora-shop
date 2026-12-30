import React from "react";
import { Star } from "lucide-react";

export const StarRating: React.FC<{ rating: number; count?: number; size?: number }> = ({ rating, count, size = 14 }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="flex" role="img" aria-label={`${rating.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} width={size} height={size} strokeWidth={1.4} className={n <= Math.round(rating) ? "fill-gold text-gold" : "text-sand"} />
      ))}
    </span>
    {count !== undefined && <span className="text-[13px] text-taupe">{count}</span>}
  </span>
);

export const StarInput: React.FC<{ value: number; onChange: (n: number) => void }> = ({ value, onChange }) => (
  <div role="radiogroup" aria-label="Your rating" className="flex">
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => onChange(n)} className="p-1.5">
        <Star className={`h-6 w-6 transition-colors ${n <= value ? "fill-gold text-gold" : "text-sand hover:text-gold"}`} strokeWidth={1.3} />
      </button>
    ))}
  </div>
);
