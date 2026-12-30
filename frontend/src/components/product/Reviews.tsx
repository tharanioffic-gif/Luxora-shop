import React, { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, ThumbsUp, X } from "lucide-react";
import { api, errorMessage, mediaUrl } from "../../lib/api";
import { formatDate, plural } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import type { Product, Review } from "../../types";
import { TextArea, TextField } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { PhotoPicker } from "../ui/PhotoPicker";
import { StarInput, StarRating } from "../ui/StarRating";

export const Reviews: React.FC<{ product: Product; onChange: () => void }> = ({ product, onChange }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [sort, setSort] = useState("newest");
  const [writing, setWriting] = useState(false);
  const { data: reviews, error, reload, setData } = useApi<Review[]>(`/reviews/product/${product.id}?sort=${sort}`);
  const { data: eligibility, reload: recheck } = useApi<{ can_review: boolean; already_reviewed: boolean }>(user ? `/reviews/product/${product.id}/eligibility` : null);

  const vote = async (review: Review) => {
    if (!user) return showToast("Sign in to mark a review as helpful.", "info");
    try {
      const { helpful_count } = await api.post<{ helpful_count: number }>(`/reviews/${review.id}/helpful`);
      setData((list) => list.map((r) => (r.id === review.id ? { ...r, helpful_count } : r)));
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };

  return (
    <section id="reviews" className="border-t border-beige py-14 sm:py-20">
      <div className="grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <div>
          <h2 className="text-3xl sm:text-4xl">Reviews</h2>
          {product.review_count > 0 ? (
            <div className="mt-4 flex items-center gap-4">
              <span className="font-serif text-6xl">{product.rating_avg.toFixed(1)}</span>
              <span>
                <StarRating rating={product.rating_avg} size={18} />
                <span className="mt-1 block text-sm text-taupe">{plural(product.review_count, "review")}</span>
              </span>
            </div>
          ) : (
            <p className="mt-3 text-taupe">No one has reviewed this piece yet.</p>
          )}
          <div className="mt-6">
            {eligibility?.can_review ? (
              <button onClick={() => setWriting(true)} className="btn-luxury">
                Write a review
              </button>
            ) : (
              <p className="max-w-xs text-sm text-taupe">
                {eligibility?.already_reviewed ? "You have reviewed this piece. Thank you." : "Reviews come from people who bought the piece here, once it has been delivered."}
              </p>
            )}
          </div>
        </div>

        <div>
          {!!reviews?.length && (
            <div className="mb-2 flex justify-end">
              <select aria-label="Sort reviews" value={sort} onChange={(e) => setSort(e.target.value)} className="min-h-[2.75rem] bg-transparent text-[15px]">
                <option value="newest">Newest first</option>
                <option value="highest">Highest rated</option>
                <option value="lowest">Lowest rated</option>
                <option value="helpful">Most helpful</option>
              </select>
            </div>
          )}
          {error && (
            <p className="text-taupe">
              {error}{" "}
              <button onClick={reload} className="underline">
                Try again
              </button>
            </p>
          )}
          <ul>
            {reviews?.map((r) => (
              <li key={r.id} className="border-t border-beige py-6 first:border-0 first:pt-0">
                <StarRating rating={r.rating} />
                {r.title && <h3 className="mt-2 font-sans text-lg font-medium tracking-normal">{r.title}</h3>}
                <p className="mt-1.5 max-w-prose">{r.body}</p>
                {r.photos.length > 0 && (
                  <div className="mt-4 flex gap-2">
                    {r.photos.map((url) => (
                      <a key={url} href={mediaUrl(url)} target="_blank" rel="noreferrer">
                        <img src={mediaUrl(url)} alt={`From ${r.author_name}’s review`} loading="lazy" className="h-24 w-20 object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-taupe">
                  <span>
                    {r.author_name}, {formatDate(r.created_at)}
                  </span>
                  {r.is_verified_purchase && (
                    <span className="flex items-center gap-1.5 text-moss">
                      <BadgeCheck className="h-4 w-4" strokeWidth={1.5} /> Verified purchase
                    </span>
                  )}
                  <button onClick={() => vote(r)} className="flex min-h-[2.25rem] items-center gap-1.5 hover:text-obsidian">
                    <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.5} /> Helpful{r.helpful_count > 0 && ` (${r.helpful_count})`}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {!user && (
        <p className="mt-6 text-sm text-taupe">
          Bought this? <Link to="/login" state={{ from: `/product/${product.slug}` }} className="underline">Sign in</Link> to review it.
        </p>
      )}
      <ReviewForm
        open={writing}
        product={product}
        onClose={() => setWriting(false)}
        onDone={() => {
          setWriting(false);
          reload();
          recheck();
          onChange();
        }}
      />
    </section>
  );
};

const ReviewForm: React.FC<{ open: boolean; product: Product; onClose: () => void; onDone: () => void }> = ({ open, product, onClose, onDone }) => {
  const { showToast } = useToast();
  const { busy, run } = useAction();
  const [form, setForm] = useState({ rating: 0, title: "", body: "", photos: [] as string[] });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.rating) return showToast("Choose a star rating first.", "info");
    run(async () => {
      await api.post(`/reviews/product/${product.id}`, form);
      onDone();
    }, "Thank you. Your review is live.");
  };
  const upload = (file: File) =>
    run(async () => {
      const body = new FormData();
      body.append("photo", file);
      const { url } = await api.upload<{ url: string }>("/reviews/upload-photo", body);
      setForm((f) => ({ ...f, photos: [...f.photos, url] }));
    });

  return (
    <Modal open={open} onClose={onClose} title={`Review the ${product.name}`}>
      <form onSubmit={submit} className="space-y-5">
        <StarInput value={form.rating} onChange={(rating) => setForm({ ...form, rating })} />
        <TextField label="Headline (optional)" maxLength={140} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <TextArea label="Your review" required minLength={5} maxLength={2000} hint="How does it fit, feel and wash?" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        {form.photos.length > 0 && (
          <div className="flex gap-2">
            {form.photos.map((url) => (
              <div key={url} className="relative">
                <img src={mediaUrl(url)} alt="Your upload" className="h-24 w-20 object-cover" />
                <button type="button" aria-label="Remove photo" onClick={() => setForm({ ...form, photos: form.photos.filter((p) => p !== url) })} className="absolute right-0 top-0 bg-ivory p-1.5">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {form.photos.length < 4 && <PhotoPicker label="Add a photo" disabled={busy} onPick={upload} onReject={(m) => showToast(m, "error")} />}
        <button disabled={busy} className="btn-luxury w-full">
          Publish review
        </button>
      </form>
    </Modal>
  );
};
