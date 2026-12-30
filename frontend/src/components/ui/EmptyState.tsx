import React from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  children?: React.ReactNode;
}> = ({ icon, title, description, actionLabel, actionTo, children }) => (
  <div className="mx-auto max-w-md px-4 py-20 text-center">
    {icon && <div className="mb-5 flex justify-center text-gold-dark [&>svg]:h-8 [&>svg]:w-8 [&>svg]:stroke-[1.25]">{icon}</div>}
    <h2 className="mb-3 text-3xl">{title}</h2>
    <p className="mb-7 text-taupe">{description}</p>
    {actionLabel && actionTo && (
      <Link to={actionTo} className="btn-luxury">
        {actionLabel}
      </Link>
    )}
    {children}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div role="alert" className="mx-auto max-w-md px-4 py-16 text-center">
    <h2 className="mb-3 text-3xl">That did not load</h2>
    <p className="mb-7 text-taupe">{message}</p>
    {onRetry && (
      <button onClick={onRetry} className="btn-outline-luxury">
        <RefreshCw className="h-4 w-4" /> Try again
      </button>
    )}
  </div>
);
