import React from "react";

export const Skeleton: React.FC<{ className?: string }> = ({ className = "" }) => <div aria-hidden className={`shimmer ${className}`} />;

export const ProductGridSkeleton: React.FC<{ count?: number }> = ({ count = 8 }) => (
  <div role="status" aria-label="Loading" className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 lg:grid-cols-4">
    {Array.from({ length: count }, (_, i) => (
      <div key={i}>
        <Skeleton className="mb-4 aspect-[3/4]" />
        <Skeleton className="mb-2 h-4 w-3/4" />
        <Skeleton className="h-4 w-20" />
      </div>
    ))}
  </div>
);

/** The thread-drawing mark shown while a page or its data loads. */
export const PageLoader: React.FC = () => (
  <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-5">
    <span className="font-serif text-2xl">LUXORA</span>
    <span className="shimmer h-px w-32 !bg-[length:300%_100%] [background-image:linear-gradient(100deg,#E2D5C2_30%,#7D5F26_50%,#E2D5C2_70%)]" />
    <span className="sr-only">Loading</span>
  </div>
);
