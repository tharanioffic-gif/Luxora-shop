import React from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { api } from "../lib/api";
import { formatCount, formatDate } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { shareLink } from "../components/product/SavedOutfits";
import { ErrorState } from "../components/ui/EmptyState";
import { PageHead } from "../components/ui/Section";
import { PageLoader } from "../components/ui/Skeleton";

interface Tier {
  name: string;
  min_points: number;
  points_per_100: number;
  early_access: boolean;
  birthday_points: number;
  free_express: boolean;
}
interface Loyalty {
  points_balance: number;
  lifetime_points: number;
  tier: string;
  all_tiers: Tier[];
  next_tier: string | null;
  points_to_next_tier: number;
  referral_code: string;
  referrals_count: number;
  birthday_month: string | null;
  is_birthday_month: boolean;
  birthday_claimed_this_year: boolean;
  transactions: { id: string; points: number; balance_after: number; description: string; created_at: string }[];
}

export const LoyaltyPage: React.FC = () => {
  useTitle("Rewards");
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const { busy, run } = useAction();
  const { data, error, reload } = useApi<Loyalty>("/loyalty");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const current = data.all_tiers.find((t) => t.name === data.tier)!;
  const next = data.all_tiers.find((t) => t.name === data.next_tier);
  const progress = next ? ((data.lifetime_points - current.min_points) / (next.min_points - current.min_points)) * 100 : 100;

  return (
    <div className="page">
      <section className="on-dark mt-8 grid gap-10 bg-obsidian px-6 py-12 text-ivory sm:px-12 lg:grid-cols-2 lg:items-end lg:py-16">
        <div>
          <p className="text-ivory/70">{data.tier} member</p>
          <h1 data-testid="points" className="mt-2 text-6xl text-gold-soft sm:text-8xl">
            {formatCount(data.points_balance)}
          </h1>
          <p className="mt-3 text-lg">points to spend. Each one takes ₹1 off at checkout.</p>
        </div>
        <div>
          <div className="h-0.5 bg-ivory/20">
            <div className="h-full bg-gold-soft" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
          <p className="mt-3 text-ivory/80">{next ? `Earn ${formatCount(data.points_to_next_tier)} more points to reach ${next.name}.` : "You are at the highest level. Thank you."}</p>
        </div>
      </section>

      <div className="grid gap-5 py-12 lg:grid-cols-2">
        <section className="border border-sand p-6 sm:p-8">
          <h2 className="text-2xl">Your birthday</h2>
          {data.birthday_claimed_this_year ? (
            <p className="mt-3 text-taupe">You have collected this year’s birthday points. See you next {data.birthday_month}.</p>
          ) : data.is_birthday_month ? (
            <>
              <p className="mb-5 mt-3">Happy birthday month. {current.birthday_points} points are waiting.</p>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    showToast((await api.post<{ message: string }>("/loyalty/claim-birthday")).message);
                    reload();
                    refreshUser();
                  })
                }
                className="btn-gold"
              >
                Collect them
              </button>
            </>
          ) : data.birthday_month ? (
            <p className="mt-3 text-taupe">{current.birthday_points} points will be ready for you in {data.birthday_month}.</p>
          ) : (
            <p className="mt-3 text-taupe">
              <Link to="/account?tab=details" className="text-obsidian underline underline-offset-4">Add your date of birth</Link> to receive {current.birthday_points} points every year.
            </p>
          )}
        </section>
        <section className="border border-sand p-6 sm:p-8">
          <h2 className="text-2xl">Invite a friend</h2>
          <p className="mb-5 mt-3 text-taupe">You both benefit: they join with your code, and you receive 250 points when their first order is delivered.</p>
          <div className="flex flex-wrap items-center gap-4">
            <code className="bg-cream px-4 py-3 font-sans text-lg tracking-wide">{data.referral_code}</code>
            <button onClick={() => shareLink(`/register?ref=${data.referral_code}`, "Join me at LUXORA", showToast)} className="btn-outline-luxury">
              Share your link
            </button>
          </div>
          {data.referrals_count > 0 && <p className="mt-4 text-sm text-taupe">{data.referrals_count} joined with your code so far.</p>}
        </section>
      </div>

      <section className="py-8">
        <h2 className="mb-6 text-3xl">What each level gives you</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left">
            <thead>
              <tr className="border-b border-obsidian">
                <th className="py-3" />
                {data.all_tiers.map((t) => (
                  <th key={t.name} scope="col" className={`px-4 py-3 font-serif text-xl font-normal ${t.name === data.tier ? "bg-cream" : ""}`}>
                    {t.name}
                    {t.name === data.tier && <span className="ml-2 font-sans text-sm text-gold-dark">you</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Points earned in total", (t) => formatCount(t.min_points)],
                  ["Points per ₹100 spent", (t) => t.points_per_100],
                  ["Birthday points", (t) => formatCount(t.birthday_points)],
                  ["Early access to drops", (t) => t.early_access],
                  ["Free express delivery", (t) => t.free_express],
                ] as [string, (t: Tier) => string | number | boolean][]
              ).map(([label, value]) => (
                <tr key={label} className="border-b border-beige">
                  <th scope="row" className="py-3.5 pr-4 font-normal text-taupe">
                    {label}
                  </th>
                  {data.all_tiers.map((t) => {
                    const v = value(t);
                    return (
                      <td key={t.name} className={`px-4 py-3.5 ${t.name === data.tier ? "bg-cream" : ""}`}>
                        {v === true ? <Check className="h-4 w-4" aria-label="Yes" /> : v === false ? <span className="text-taupe">Not included</span> : v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="py-8">
        <h2 className="mb-6 text-3xl">Points history</h2>
        {data.transactions.length ? (
          <ul className="border-t border-beige">
            {data.transactions.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-6 border-b border-beige py-4">
                <span>
                  {t.description}
                  <span className="block text-sm text-taupe">{formatDate(t.created_at)}</span>
                </span>
                <span className="text-right tabular-nums">
                  <span className={t.points > 0 ? "text-moss" : ""}>
                    {t.points > 0 ? "+" : "−"}
                    {formatCount(Math.abs(t.points))}
                  </span>
                  <span className="block text-sm text-taupe">{formatCount(t.balance_after)} left</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-taupe">Points appear here once your first order is delivered.</p>
        )}
      </section>
    </div>
  );
};
