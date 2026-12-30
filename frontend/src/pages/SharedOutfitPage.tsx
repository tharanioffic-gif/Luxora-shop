import React from "react";
import { Link, useParams } from "react-router-dom";
import { formatINR, plural } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import type { OutfitView } from "../types";
import { EmptyState } from "../components/ui/EmptyState";
import { ProductGrid } from "../components/ui/ProductCard";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

export const SharedOutfitPage: React.FC = () => {
  const { token } = useParams();
  const { data, error } = useApi<OutfitView>(`/ai/outfits/share/${token}`);
  useTitle(data?.name ?? "Shared outfit");
  if (error) return <EmptyState title="This outfit is gone" description="The person who shared it may have deleted it." actionLabel="Build your own" actionTo="/outfit-builder" />;
  if (!data) return <PageLoader />;
  return (
    <div className="page">
      <PageHead
        title={data.name}
        action={
          <Link to={`/outfit-builder?pieces=${data.pieces.map((p) => p.product.id).join(",")}`} className="btn-luxury">
            Make it yours
          </Link>
        }
      >
        {plural(data.pieces.length, "piece")} for {formatINR(data.total_price)}.{data.unavailable_count > 0 && ` ${plural(data.unavailable_count, "piece")} from this outfit is no longer sold.`}
      </PageHead>
      <ProductGrid products={data.pieces.map((p) => p.product)} />
    </div>
  );
};
