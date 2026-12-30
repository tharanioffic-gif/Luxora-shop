import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Share2 } from "lucide-react";
import { api, errorMessage, mediaUrl } from "../lib/api";
import { OCCASIONS } from "../lib/catalog";
import { formatDate, plural, statusLabel } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { CommunityPost, Product } from "../types";
import { shareLink } from "../components/product/SavedOutfits";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { SelectField, TextArea } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { PhotoPicker } from "../components/ui/PhotoPicker";
import { PageHead } from "../components/ui/Section";
import { Skeleton } from "../components/ui/Skeleton";

const STYLES = ["Minimalist", "Casual", "Streetwear", "Luxury", "Chic", "Vintage", "Feminine", "Formal"];
const REPORT_REASONS = ["Nudity or sexual content", "Harassment or hate", "Not their own photo", "Advertising or spam", "Something else"];

export const CommunityPage: React.FC = () => {
  useTitle("Community");
  const [params, setParams] = useSearchParams();
  const single = params.get("post");
  const saved = params.get("view") === "saved";
  const { user, loading: signingIn } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [composing, setComposing] = useState(false);
  const query = single ? `?post=${encodeURIComponent(single)}` : saved ? "?saved=true" : "";
  const { data: posts, error, reload, setData } = useApi<CommunityPost[]>(`/community/posts${query}`);

  const needUser = () => {
    if (user) return true;
    if (signingIn) {
      showToast("Still signing you in. Try again in a moment.", "info");
      return false;
    }
    navigate("/login", { state: { from: `/community${single ? `?post=${single}` : ""}` } });
    return false;
  };
  const replace = (id: string, change: Partial<CommunityPost>) => setData((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));

  return (
    <div className="page">
      <PageHead
        title="How you wear it"
        action={
          <button disabled={signingIn} onClick={() => needUser() && setComposing(true)} className="btn-luxury">
            Share a look
          </button>
        }
      >
        Outfits from people who shop here. Please read the <Link to="/community-guidelines" className="text-obsidian underline underline-offset-4">guidelines</Link> before you post.
      </PageHead>

      {single ? (
        <Link to="/community" className="mb-8 inline-block underline underline-offset-4">See all looks</Link>
      ) : (
        <div className="mb-8 flex gap-6 text-[15px]">
          <button aria-pressed={!saved} onClick={() => setParams({})} className={`pb-1 ${!saved ? "border-b border-obsidian" : "text-taupe"}`}>Everyone</button>
          <button disabled={signingIn} aria-pressed={saved} onClick={() => needUser() && setParams({ view: "saved" })} className={`pb-1 ${saved ? "border-b border-obsidian" : "text-taupe"}`}>Saved</button>
        </div>
      )}

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !posts ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>
      ) : posts.length ? (
        <div className={single ? "max-w-xl" : "gap-x-5 sm:columns-2 lg:columns-3"}>
          {posts.map((p) => (
            <Post key={p.id} post={p} open={!!single} needUser={needUser} onChange={(c) => replace(p.id, c)} onGone={() => setData((l) => l.filter((x) => x.id !== p.id))} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={single ? "This look is gone" : saved ? "Nothing saved yet" : "Be the first"}
          description={single ? "It was removed, or the link is wrong." : saved ? "Tap the bookmark on a look to keep it here." : "Share how you wear a piece and start things off."}
        />
      )}

      <Compose
        open={composing}
        onClose={() => setComposing(false)}
        onPosted={() => {
          setComposing(false);
          setParams({});
          reload();
        }}
      />
    </div>
  );
};

const Post: React.FC<{ post: CommunityPost; open: boolean; needUser: () => boolean; onChange: (c: Partial<CommunityPost>) => void; onGone: () => void }> = ({ post, open, needUser, onChange, onGone }) => {
  const { showToast } = useToast();
  const { busy, run } = useAction();
  const [comments, setComments] = useState(open);
  const [body, setBody] = useState("");
  const [dialog, setDialog] = useState<"report" | "delete" | null>(null);
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");

  const act = async (work: () => Promise<Partial<CommunityPost>>) => {
    if (!needUser()) return;
    try {
      onChange(await work());
    } catch (err) {
      showToast(errorMessage(err), "error");
    }
  };
  const like = () => act(async () => {
    const r = await api.post<{ likes_count: number; liked: boolean }>(`/community/posts/${post.id}/like`);
    return { likes_count: r.likes_count, liked_by_me: r.liked };
  });
  const save = () => act(async () => ({ saved_by_me: (await api.post<{ saved: boolean }>(`/community/posts/${post.id}/save`)).saved }));
  const comment = (e: React.FormEvent) => {
    e.preventDefault();
    act(async () => {
      const c = await api.post<CommunityPost["comments"][number]>(`/community/posts/${post.id}/comments`, { body });
      setBody("");
      return { comments: [...post.comments, c], comments_count: post.comments_count + 1 };
    });
  };

  return (
    <article data-testid="post" className="mb-10 break-inside-avoid">
      <img src={mediaUrl(post.image_url)} alt={post.caption} loading="lazy" className="w-full" />
      <div className="flex items-center gap-1 py-1">
        <button onClick={like} aria-pressed={post.liked_by_me} aria-label={post.liked_by_me ? "Unlike" : "Like"} className="-ml-2.5 flex items-center gap-1.5 p-2.5">
          <Heart className={`h-5 w-5 ${post.liked_by_me ? "fill-obsidian" : ""}`} strokeWidth={1.4} /> <span className="text-sm">{post.likes_count}</span>
        </button>
        <button onClick={() => setComments(!comments)} aria-expanded={comments} aria-label={plural(post.comments_count, "comment")} className="flex items-center gap-1.5 p-2.5">
          <MessageCircle className="h-5 w-5" strokeWidth={1.4} /> <span className="text-sm">{post.comments_count}</span>
        </button>
        <button onClick={() => shareLink(`/community?post=${post.id}`, `A look by ${post.author_name}`, showToast)} aria-label="Share" className="p-2.5">
          <Share2 className="h-[18px] w-[18px]" strokeWidth={1.4} />
        </button>
        <button onClick={save} aria-pressed={post.saved_by_me} aria-label={post.saved_by_me ? "Remove from saved" : "Save"} className="ml-auto p-2.5">
          <Bookmark className={`h-5 w-5 ${post.saved_by_me ? "fill-obsidian" : ""}`} strokeWidth={1.4} />
        </button>
        <button onClick={() => (post.is_mine ? setDialog("delete") : needUser() && setDialog("report"))} aria-label={post.is_mine ? "Delete this look" : "Report this look"} className="-mr-2.5 p-2.5">
          <MoreHorizontal className="h-5 w-5" strokeWidth={1.4} />
        </button>
      </div>
      <p>
        <strong className="font-medium">{post.author_name}</strong> {post.caption}
      </p>
      {post.tagged_products.length > 0 && (
        <p className="mt-1.5 text-[15px] text-taupe">
          Wearing{" "}
          {post.tagged_products.map((t, i) => (
            <React.Fragment key={t.id}>
              {i > 0 && ", "}
              <Link to={`/product/${t.slug}`} className="text-obsidian underline underline-offset-4">{t.name}</Link>
            </React.Fragment>
          ))}
        </p>
      )}
      <p className="mt-1 text-sm text-taupe">{formatDate(post.created_at)}</p>

      {comments && (
        <div className="mt-4 border-t border-beige pt-4">
          <ul className="space-y-2.5">
            {post.comments.map((c) => (
              <li key={c.id} className="text-[15px]">
                <strong className="font-medium">{c.author_name}</strong> {c.body}
              </li>
            ))}
          </ul>
          <form onSubmit={comment} className="mt-3 flex border-b border-sand focus-within:border-obsidian">
            <input required maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Add a comment" placeholder="Add a comment" className="min-w-0 flex-1 bg-transparent py-2 focus:outline-none" />
            <button className="px-2 text-sm font-medium">Send</button>
          </form>
        </div>
      )}

      <Modal open={dialog === "report"} onClose={() => setDialog(null)} title="Report this look">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await api.post<{ message: string }>(`/community/posts/${post.id}/report`, { reason, details });
              setDialog(null);
              showToast(r.message);
            });
          }}
          className="space-y-5"
        >
          <SelectField label="What is wrong with it?" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REPORT_REASONS.map((r) => <option key={r}>{r}</option>)}
          </SelectField>
          <TextArea label="More detail (optional)" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
          <button disabled={busy} className="btn-luxury">Send report</button>
        </form>
      </Modal>
      <Modal open={dialog === "delete"} onClose={() => setDialog(null)} title="Delete your look?">
        <p className="mb-6">Its likes and comments go with it.</p>
        <button disabled={busy} onClick={() => run(async () => { await api.del(`/community/posts/${post.id}`); onGone(); }, "Look deleted.")} className="btn-luxury">Delete</button>
      </Modal>
    </article>
  );
};

const Compose: React.FC<{ open: boolean; onClose: () => void; onPosted: () => void }> = ({ open, onClose, onPosted }) => {
  const { showToast } = useToast();
  const { busy, run } = useAction();
  const { data } = useApi<{ items: Product[] }>(open ? "/catalog/products?page_size=120&sort=popular" : null);
  const empty = { image_url: "", caption: "", style_tag: STYLES[0], occasion: OCCASIONS[0], tagged_product_ids: [] as string[] };
  const [form, setForm] = useState(empty);
  const tagged = data?.items.filter((p) => form.tagged_product_ids.includes(p.id)) ?? [];

  const upload = (file: File) =>
    run(async () => {
      const body = new FormData();
      body.append("photo", file);
      const { url } = await api.upload<{ url: string }>("/community/upload-image", body);
      setForm((f) => ({ ...f, image_url: url }));
    });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.image_url) return showToast("Add a photo first.", "info");
    run(async () => {
      await api.post("/community/posts", form);
      setForm(empty);
      onPosted();
    }, "Your look is live.");
  };

  return (
    <Modal open={open} onClose={onClose} title="Share a look">
      <form onSubmit={submit} className="space-y-5">
        {form.image_url ? (
          <div>
            <img src={mediaUrl(form.image_url)} alt="Your look" className="max-h-80 w-full bg-cream object-contain" />
            <button type="button" onClick={() => setForm({ ...form, image_url: "" })} className="mt-2 text-sm underline underline-offset-4">Use another photo</button>
          </div>
        ) : (
          <PhotoPicker label={busy ? "Uploading…" : "Add a photo"} disabled={busy} onPick={upload} onReject={(m) => showToast(m, "error")} />
        )}
        <TextArea label="Caption" rows={2} required minLength={3} maxLength={1000} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
        <div className="grid grid-cols-2 gap-4">
          <SelectField label="Style" value={form.style_tag} onChange={(e) => setForm({ ...form, style_tag: e.target.value })}>
            {STYLES.map((s) => <option key={s}>{s}</option>)}
          </SelectField>
          <SelectField label="Occasion" value={form.occasion} onChange={(e) => setForm({ ...form, occasion: e.target.value })}>
            {OCCASIONS.map((o) => <option key={o} value={o}>{statusLabel(o)}</option>)}
          </SelectField>
        </div>
        <div>
          <SelectField label="Pieces you are wearing (up to 5)" value="" disabled={form.tagged_product_ids.length >= 5} onChange={(e) => e.target.value && setForm({ ...form, tagged_product_ids: [...form.tagged_product_ids, e.target.value] })}>
            <option value="">Choose a piece</option>
            {data?.items.filter((p) => !form.tagged_product_ids.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SelectField>
          <div className="mt-2 flex flex-wrap gap-2">
            {tagged.map((p) => (
              <button key={p.id} type="button" onClick={() => setForm({ ...form, tagged_product_ids: form.tagged_product_ids.filter((x) => x !== p.id) })} aria-label={`Remove ${p.name}`} className="chip min-h-[2rem] px-3 text-sm">
                {p.name} ×
              </button>
            ))}
          </div>
        </div>
        <button disabled={busy} className="btn-luxury w-full">Post</button>
      </form>
    </Modal>
  );
};
