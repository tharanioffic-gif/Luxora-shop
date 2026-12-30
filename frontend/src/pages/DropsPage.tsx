import React from "react";
import { Link } from "react-router-dom";
import { mediaUrl } from "../lib/api";
import { formatDate, plural } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import type { Collection, Product } from "../types";
import { NotifyForm } from "../components/product/NotifyForm";
import { CountdownTimer } from "../components/ui/CountdownTimer";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { ProductGrid } from "../components/ui/ProductCard";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

export const DropsPage: React.FC = () => {
  useTitle("Drops");
  const { data, error, reload } = useApi<Collection[]>("/collections?exclusive_only=true");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  if (!data.length) return <EmptyState title="No drops planned right now" description="Subscribe to the newsletter below and you will hear about the next one first." actionLabel="Shop the collection" actionTo="/shop" />;
  const upcoming = data.filter((c) => !c.is_live);
  const live = data.filter((c) => c.is_live);
  return (
    <div className="page">
      <PageHead title="Drops">Small collections, made once. Each opens at a set time, and some open early for members.</PageHead>
      <div className="space-y-20">
        {[...upcoming, ...live].map((c) => (
          <Drop key={c.id} drop={c} onLaunch={reload} />
        ))}
      </div>
    </div>
  );
};

const Drop: React.FC<{ drop: Collection; onLaunch: () => void }> = ({ drop, onLaunch }) => {
  const { data } = useApi<{ products: Product[] }>(`/collections/${drop.slug}`);
  return (
    <article>
      <div className="on-dark grid bg-obsidian text-ivory lg:grid-cols-2">
        <img src={mediaUrl(drop.banner_image_url)} alt="" className="aspect-[4/3] h-full w-full object-cover lg:aspect-auto lg:max-h-[42rem]" />
        <div className="flex flex-col justify-center gap-7 px-5 py-10 sm:p-12">
          <div>
            <h2 className="text-4xl sm:text-6xl">{drop.name}</h2>
            <p className="mt-4 max-w-md text-ivory/75">{drop.description}</p>
          </div>
          {drop.is_live ? (
            <>
              <p>Open now, with {plural(drop.product_count ?? 0, "piece")}.{drop.ends_at && ` Closes ${formatDate(drop.ends_at, true)}.`}</p>
              <Link to={`/shop?collection=${drop.slug}`} className="btn-gold self-start">
                Shop {drop.name}
              </Link>
            </>
          ) : (
            <>
              {drop.launch_at && (
                <div>
                  <CountdownTimer targetDate={drop.launch_at} onDone={onLaunch} />
                  <p className="mt-4 text-ivory/75">Opens {formatDate(drop.launch_at, true)}</p>
                </div>
              )}
              {drop.has_early_access ? (
                <p className="border-l-2 border-gold-soft pl-4">Your membership includes early access. You can buy these pieces now.</p>
              ) : (
                <>
                  {drop.early_access_tier && (
                    <p>
                      {drop.early_access_tier} members can buy now.{" "}
                      <Link to="/loyalty" className="underline underline-offset-4">
                        See how membership works
                      </Link>
                    </p>
                  )}
                  <div className="max-w-md bg-ivory p-4 text-obsidian">
                    <NotifyForm target={{ alert_type: "collection_launch", collection_id: drop.id }} label="Tell me when it opens" />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {!!data?.products.length && (
        <div className="pt-8">
          <ProductGrid products={data.products} />
        </div>
      )}
    </article>
  );
};
