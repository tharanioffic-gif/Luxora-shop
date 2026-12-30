import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { mediaUrl } from "../lib/api";
import { formatDate, formatINR } from "../lib/format";
import { useApi, useTitle } from "../lib/hooks";
import { fadeUp, LUXURY_EASE } from "../lib/motion";
import type { Category, Collection, Offers, Product } from "../types";
import { CountdownTimer } from "../components/ui/CountdownTimer";
import { ErrorState } from "../components/ui/EmptyState";
import { ProductGrid } from "../components/ui/ProductCard";
import { SectionHead } from "../components/ui/Section";
import { ProductGridSkeleton, Skeleton } from "../components/ui/Skeleton";

interface Page {
  items: Product[];
}
interface Look {
  title: string;
  occasion: string;
  total: number;
  products: Product[];
}

const OCCASIONS = [
  { slug: "office", name: "The office", image: "/images/blazer-detail.webp" },
  { slug: "party", name: "An evening out", image: "/images/dress-editorial.webp" },
  { slug: "wedding", name: "A wedding", image: "/images/gown-full.webp" },
  { slug: "vacation", name: "Time away", image: "/images/cream-knit.webp" },
  { slug: "casual", name: "The weekend", image: "/images/men-editorial.webp" },
];

const LOOKBOOK = [
  { image: "/images/lookbook-coat.webp", caption: "Outerwear", to: "/shop?category=jackets", shape: "aspect-[3/4]" },
  { image: "/images/men-editorial.webp", caption: "Menswear", to: "/shop?gender=men", shape: "aspect-[4/5] lg:mt-16" },
  { image: "/images/satin-skirt.webp", caption: "Satin, cut on the bias", to: "/shop?category=skirts", shape: "aspect-[3/4] lg:mt-6" },
  { image: "/images/accessories-editorial.webp", caption: "Finishing pieces", to: "/shop?category=accessories", shape: "aspect-[4/5] lg:mt-24" },
];

const ProductRow: React.FC<{ query: string; title: string; note?: string; linkTo: string; linkLabel: string }> = ({ query, ...head }) => {
  const { data, error, loading, reload } = useApi<Page>(`/catalog/products?${query}&page_size=4`);
  if (data && !data.items.length) return null;
  return (
    <section className="page py-14 sm:py-20">
      <SectionHead {...head} />
      {data ? <ProductGrid products={data.items} /> : loading ? <ProductGridSkeleton count={4} /> : <ErrorState message={error!} onRetry={reload} />}
    </section>
  );
};

const Hero: React.FC = () => (
  <section className="relative lg:h-[calc(100svh-6.6rem)] lg:max-h-[60rem] lg:min-h-[36rem]">
    <picture>
      <source media="(min-width: 1024px)" srcSet="/images/hero-campaign.webp" />
      <img src="/images/hero-portrait.webp" alt="A model in a draped ivory satin gown, standing in a sunlit stone hall" {...{ fetchpriority: "high" }} className="h-[66svh] w-full object-cover object-[50%_20%] lg:absolute lg:inset-0 lg:h-full lg:object-[50%_35%]" />
    </picture>
    <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-r from-obsidian/80 via-obsidian/45 via-35% to-transparent to-60% lg:block" />
    <div className="page relative flex h-full flex-col justify-end pb-4 pt-8 lg:pb-16 lg:pt-0">
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: LUXURY_EASE }} className="lg:w-[41%] lg:text-ivory">
        <h1 className="text-[3.4rem] leading-[0.98] sm:text-7xl xl:text-[6.25rem]">
          Evening, <em className="font-normal">unhurried</em>
        </h1>
        <p className="mt-5 max-w-sm text-lg leading-relaxed lg:text-ivory/85">Draped satin, sharp tailoring and a stylist who knows every piece in the shop.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/shop?collection=solstice-evening" className="btn-gold">
            Shop the evening collection
          </Link>
          <Link to="/stylist" className="btn-outline-luxury lg:border-ivory/80 lg:text-ivory lg:hover:bg-ivory lg:hover:text-obsidian">
            Ask the stylist
          </Link>
        </div>
      </motion.div>
    </div>
  </section>
);

const Categories: React.FC = () => {
  const { data } = useApi<Category[]>("/catalog/categories");
  return (
    <section className="pt-16 sm:pt-24">
      <div className="page">
        <SectionHead title="Shop by category" linkTo="/shop" linkLabel="See everything" />
      </div>
      <div className="scroll-row flex snap-x scroll-px-4 gap-3 sm:scroll-px-6 lg:scroll-px-10 overflow-x-auto px-4 sm:gap-5 sm:px-6 lg:px-10 2xl:justify-center">
        {(data ?? Array.from({ length: 6 }, () => null)).map((c, i) =>
          c ? (
            <Link key={c.id} to={`/shop?category=${c.slug}`} className="group w-40 shrink-0 snap-start sm:w-52">
              <div className="aspect-[4/5] overflow-hidden bg-cream">
                <img src={mediaUrl(c.image_url)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-[1200ms] group-hover:scale-[1.05]" />
              </div>
              <span className="mt-3 block text-[15px]">{c.name}</span>
            </Link>
          ) : (
            <Skeleton key={i} className="aspect-[4/5] w-40 shrink-0 sm:w-52" />
          ),
        )}
      </div>
    </section>
  );
};

const Collections: React.FC<{ collections: Collection[] }> = ({ collections }) => {
  const live = collections.filter((c) => c.is_live && c.is_featured && c.product_count);
  // The current season leads; the rest follow.
  const [lead, ...rest] = [...live].sort((a, b) => Number(b.is_exclusive) - Number(a.is_exclusive));
  const { data } = useApi<Page>(lead ? `/catalog/products?collection=${lead.slug}&sort=popular&page_size=2` : null);
  if (!lead) return null;
  return (
    <section className="page py-14 sm:py-20">
      <SectionHead title="Trending collections" />
      <div className="grid gap-x-5 gap-y-10 lg:grid-cols-2">
        <CollectionTile collection={lead} className="aspect-[4/5] lg:aspect-auto lg:h-full lg:min-h-[34rem]" />
        {data && (
          <div className="grid content-end gap-8">
            <p className="max-w-md font-serif text-2xl leading-snug lg:text-3xl">
              {lead.description} <span className="text-gold-dark">Our {lead.season?.toLowerCase()} collection.</span>
            </p>
            <div className="grid grid-cols-2 gap-3 sm:gap-5 [&>div]:contents">
              <ProductGrid products={data.items} />
            </div>
          </div>
        )}
      </div>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {rest.map((c) => (
          <CollectionTile key={c.id} collection={c} className="aspect-[4/3]" />
        ))}
      </div>
    </section>
  );
};

const CollectionTile: React.FC<{ collection: Collection; className: string }> = ({ collection, className }) => (
  <Link to={`/shop?collection=${collection.slug}`} className={`on-dark group relative block overflow-hidden bg-charcoal text-ivory ${className}`}>
    <img src={mediaUrl(collection.banner_image_url)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[50%_25%] transition-transform duration-[1400ms] group-hover:scale-[1.03]" />
    <div className="absolute inset-0 bg-gradient-to-t from-obsidian/75 via-obsidian/10 to-transparent" />
    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 sm:p-8">
      <span>
        <span className="block font-serif text-3xl sm:text-4xl">{collection.name}</span>
        <span className="mt-1 block text-sm text-ivory/85">{collection.season}</span>
      </span>
      <ArrowRight className="mb-1 h-6 w-6 shrink-0 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.2} />
    </div>
  </Link>
);

const TrendingLooks: React.FC = () => {
  const { data } = useApi<Look[]>("/ai/outfits/trending");
  if (!data?.length) return null;
  return (
    <section className="bg-cream py-16 sm:py-24">
      <div className="page">
        <SectionHead title="Outfits people are wearing" note="Complete looks, built from pieces in stock today." linkTo="/outfit-builder" linkLabel="Build your own" />
        <div className="grid gap-10 lg:grid-cols-3 lg:gap-6">
          {data.map((look) => (
            <motion.article key={look.title} {...fadeUp} className="flex flex-col">
              <div className="grid aspect-square grid-cols-[1.6fr_1fr] gap-1.5">
                <img src={mediaUrl(look.products[0].images[0]?.url)} alt={look.products[0].name} loading="lazy" className="h-full min-h-0 w-full object-cover" />
                <div className="grid min-h-0 gap-1.5" style={{ gridTemplateRows: `repeat(${Math.max(1, Math.min(3, look.products.length - 1))}, minmax(0, 1fr))` }}>
                  {look.products.slice(1, 4).map((p) => (
                    <img key={p.id} src={mediaUrl(p.images[0]?.url)} alt={p.name} loading="lazy" className="h-full min-h-0 w-full object-cover" />
                  ))}
                </div>
              </div>
              <h3 className="mt-5 text-2xl">{look.title}</h3>
              <ul className="mt-2 flex-1 text-taupe">
                {look.products.map((p) => (
                  <li key={p.id}>
                    <Link to={`/product/${p.slug}`} className="hover:text-obsidian hover:underline">
                      {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex items-center justify-between border-t border-sand pt-4">
                <span>{formatINR(look.total)}</span>
                <Link to={`/outfit-builder?pieces=${look.products.map((p) => p.id).join(",")}`} className="link-line text-sm font-medium">
                  Open in the outfit builder
                </Link>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
};

const DiscoverStyle: React.FC = () => {
  const [ask, setAsk] = useState("");
  const navigate = useNavigate();
  const go = (text: string) => navigate(`/stylist?ask=${encodeURIComponent(text)}`);
  return (
    <section className="on-dark bg-obsidian py-20 text-ivory sm:py-28">
      <div className="page grid gap-14 lg:grid-cols-[1.5fr_1fr] lg:gap-20">
        <motion.div {...fadeUp} className="min-w-0">
          <h2 className="text-4xl sm:text-6xl">Discover your style</h2>
          <p className="mt-4 max-w-lg text-ivory/70">Tell the stylist where you are going and what you want to spend. It answers with pieces you can buy today.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (ask.trim()) go(ask);
            }}
            className="mt-9 flex items-center border-b border-ivory/50 focus-within:border-gold-soft"
          >
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              aria-label="Ask the stylist"
              placeholder="What should I wear to…"
              className="min-w-0 flex-1 bg-transparent py-3 font-serif text-2xl placeholder:text-ivory/40 focus:outline-none sm:text-3xl"
            />
            <button aria-label="Send to the stylist" className="p-3 hover:text-gold-soft">
              <ArrowRight className="h-6 w-6" strokeWidth={1.2} />
            </button>
          </form>
          <div className="mt-5 flex flex-wrap gap-2">
            {["What should I wear for a birthday party?", "A classy office outfit under ₹6,000", "Something for a winter wedding"].map((text) => (
              <button key={text} onClick={() => go(text)} className="border border-ivory/25 px-4 py-2 text-left text-sm text-ivory/80 transition-colors hover:border-gold-soft hover:text-ivory">
                {text}
              </button>
            ))}
          </div>
        </motion.div>
        <div className="self-end">
          {[
            ["Take the style quiz", "Six questions, then a shop arranged around you.", "/quiz"],
            ["Build an outfit", "Mix pieces and colours, and see the total as you go.", "/outfit-builder"],
            ["Try it on", "See a piece on your own photo, which you can delete at any time.", "/try-on"],
          ].map(([title, text, to]) => (
            <Link key={to} to={to} className="group flex items-center justify-between gap-6 border-t border-ivory/20 py-5 last:border-b">
              <span>
                <span className="block font-serif text-2xl transition-colors group-hover:text-gold-soft">{title}</span>
                <span className="mt-1 block text-[15px] text-ivory/65">{text}</span>
              </span>
              <ArrowRight className="h-5 w-5 shrink-0 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.2} />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};

const NextDrop: React.FC<{ drop: Collection; onLaunch: () => void }> = ({ drop, onLaunch }) => (
  <section className="page py-14 sm:py-20">
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
      <motion.div {...fadeUp} className="order-2 lg:order-1">
        <h2 className="text-4xl sm:text-6xl">{drop.name}</h2>
        <p className="mt-4 max-w-md text-taupe">{drop.description}</p>
        <div className="my-9">
          <CountdownTimer targetDate={drop.launch_at!} onDone={onLaunch} />
        </div>
        <p className="mb-6 max-w-md">
          Opens {formatDate(drop.launch_at, true)}.{drop.early_access_tier && ` ${drop.early_access_tier} members can buy now.`}
        </p>
        <Link to="/drops" className="btn-luxury">
          Preview the drop
        </Link>
      </motion.div>
      <img src={mediaUrl(drop.banner_image_url)} alt="" loading="lazy" className="order-1 aspect-[4/5] w-full object-cover sm:aspect-[5/4] lg:order-2 lg:aspect-[6/7]" />
    </div>
  </section>
);

const ShopByOccasion: React.FC = () => {
  const [active, setActive] = useState(0);
  return (
    <section className="page py-14 sm:py-20">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
        <div className="relative hidden aspect-[4/5] overflow-hidden bg-cream lg:block">
          {OCCASIONS.map((o, i) => (
            <img key={o.slug} src={o.image} alt="" loading="lazy" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${i === active ? "opacity-100" : "opacity-0"}`} />
          ))}
        </div>
        <div className="flex flex-col justify-center">
          <h2 className="mb-6 text-3xl sm:text-[2.75rem]">Where are you going?</h2>
          <ul className="border-t border-sand">
            {OCCASIONS.map((o, i) => (
              <li key={o.slug} className="border-b border-sand">
                <Link to={`/shop?occasion=${o.slug}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} className="group flex items-center gap-5 py-4 lg:py-6">
                  <img src={o.image} alt="" loading="lazy" className="h-20 w-16 object-cover lg:hidden" />
                  <span className={`flex-1 font-serif text-3xl transition-colors duration-300 sm:text-5xl ${i === active ? "" : "lg:text-taupe/60"}`}>{o.name}</span>
                  <ArrowRight className="h-6 w-6 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.1} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

const SaleBanner: React.FC = () => {
  const { data } = useApi<Offers>("/catalog/offers");
  if (!data?.sale_count) return null;
  return (
    <section className="bg-gold">
      <Link to="/shop?on_sale=true" className="group page flex flex-wrap items-center justify-between gap-x-10 gap-y-5 py-10 sm:py-14">
        <span className="font-serif text-4xl sm:text-6xl">Up to {data.max_discount_percent}% off</span>
        <span className="flex items-center gap-4 text-lg">
          {data.sale_count} pieces in the sale
          <ArrowRight className="h-6 w-6 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.2} />
        </span>
      </Link>
    </section>
  );
};

const ForYou: React.FC = () => {
  const { data } = useApi<{ personalized: boolean; style_profile: string | null; items: Product[] }>("/ai/recommendations/feed");
  if (!data?.items.length) return null;
  return (
    <section className="page py-14 sm:py-20">
      <SectionHead
        title={data.personalized ? "Chosen for you" : "Start here"}
        note={data.personalized ? `Based on your ${data.style_profile?.toLowerCase() ?? "saved"} style and the occasions you dress for.` : "Take the style quiz and this row will follow your taste."}
        linkTo="/quiz"
        linkLabel={data.personalized ? "Retake the quiz" : "Take the style quiz"}
      />
      <ProductGrid products={data.items.slice(0, 4)} />
    </section>
  );
};

const Story: React.FC = () => (
  <section className="page py-14 sm:py-20">
    <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
      <div className="col-span-2 lg:col-span-4 lg:mb-4">
        <h2 className="max-w-4xl text-4xl leading-[1.08] sm:text-6xl">We would rather you owned less and wore it more.</h2>
        <p className="mt-5 max-w-xl text-lg text-taupe">
          LUXORA works in black, ivory, beige and gold, so that a jacket bought this year still goes with a skirt bought next year. That is the whole idea.{" "}
          <Link to="/about" className="text-obsidian underline underline-offset-4">
            Read our story
          </Link>
        </p>
      </div>
      {LOOKBOOK.map((l) => (
        <motion.div key={l.image} {...fadeUp}>
          <Link to={l.to} className="group block">
            <div className={`overflow-hidden ${l.shape}`}>
              <img src={l.image} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-[1400ms] group-hover:scale-[1.04]" />
            </div>
            <span className="mt-3 block text-[15px]">{l.caption}</span>
          </Link>
        </motion.div>
      ))}
    </div>
  </section>
);

export const HomePage: React.FC = () => {
  useTitle();
  const { data: collections, reload } = useApi<Collection[]>("/collections");
  const drop = collections?.find((c) => !c.is_live && c.launch_at);
  return (
    <>
      <Hero />
      <Categories />
      <ProductRow query="new_arrival=true&sort=newest" title="New arrivals" linkTo="/shop?category=new-arrivals" linkLabel="See all that is new" />
      <TrendingLooks />
      <ProductRow query="best_seller=true&sort=popular" title="Best sellers" linkTo="/shop?sort=popular" linkLabel="See what sells" />
      {collections && <Collections collections={collections} />}
      <DiscoverStyle />
      {drop && <NextDrop drop={drop} onLaunch={reload} />}
      <SaleBanner />
      <ShopByOccasion />
      <ProductRow query="featured=true" title="Featured pieces" linkTo="/shop?featured=true" linkLabel="See the full edit" />
      <ForYou />
      <Story />
    </>
  );
};
