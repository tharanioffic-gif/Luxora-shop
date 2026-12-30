import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { PageLoader } from "../ui/Skeleton";

export const ProtectedRoute: React.FC<{ children: React.ReactNode; adminOnly?: boolean }> = ({ children, adminOnly = false }) => {
  const { user, loading, isAdmin } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <PageLoader />;
  if (!user || (adminOnly && !isAdmin)) {
    return <Navigate to={adminOnly ? "/admin/login" : "/login"} state={{ from: pathname + search }} replace />;
  }
  return <>{children}</>;
};
