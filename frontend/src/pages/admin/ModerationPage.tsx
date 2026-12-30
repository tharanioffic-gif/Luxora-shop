import React, { useState } from "react";
import { api, mediaUrl } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useAction, useApi } from "../../lib/hooks";
import { ErrorState } from "../../components/ui/EmptyState";
import { PageLoader } from "../../components/ui/Skeleton";
import { StarRating } from "../../components/ui/StarRating";
import { AdminHead, Panel, Status, Table, TextButton } from "./ui";

interface Queue {
  posts: { id: string; caption: string; image_url: string; author: string; is_approved: boolean; is_flagged: boolean; reports: { reason: string; details: string }[]; created_at: string }[];
  comments: { id: string; body: string; author: string; is_hidden: boolean; created_at: string; post_caption: string }[];
  reviews: { id: string; rating: number; title: string; body: string; photos: string[]; author: string; product_name: string; is_approved: boolean; created_at: string }[];
}

export const ModerationPage: React.FC = () => {
  const { data, error, reload } = useApi<Queue>("/admin/moderation/queue");
  const [tab, setTab] = useState<"posts" | "comments" | "reviews">("posts");
  const { busy, run } = useAction();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const reported = data.posts.filter((p) => p.is_flagged).length;
  const decide = (kind: string, id: string, approved: boolean) =>
    run(async () => {
      await api.put(`/admin/moderation/${kind}/${id}?approved=${approved}`);
      reload();
    }, approved ? "It is visible." : "It is hidden.");
  const toggle = (kind: string, id: string, visible: boolean) => <TextButton disabled={busy} onClick={() => decide(kind, id, !visible)}>{visible ? "Hide" : "Show again"}</TextButton>;

  return (
    <>
      <AdminHead title="Moderation">
        <div role="group" aria-label="Show" className="flex">
          {([["posts", `Posts${reported ? ` (${reported} reported)` : ""}`], ["comments", "Comments"], ["reviews", "Reviews"]] as const).map(([key, label]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)} className="chip -ml-px">{label}</button>
          ))}
        </div>
      </AdminHead>
      <Panel>
        {tab === "posts" && (
          <Table rows={data.posts} rowKey={(p) => p.id} empty="No posts." columns={[
            { head: "Post", cell: (p) => <span className="flex min-w-[16rem] gap-4"><img src={mediaUrl(p.image_url)} alt="" className="h-24 w-[4.5rem] object-cover" /><span>{p.caption}<span className="block text-taupe">{p.author}, {formatDate(p.created_at)}</span></span></span> },
            { head: "Reports", cell: (p) => (p.reports.length ? <ul>{p.reports.map((r, i) => <li key={i}>{r.reason}<span className="block text-taupe">{r.details}</span></li>)}</ul> : <span className="text-taupe">None</span>) },
            { head: "Status", cell: (p) => <Status value={!p.is_approved ? "removed" : p.is_flagged ? "reported" : "visible"} /> },
            { head: "", cell: (p) => <span className="flex gap-4">{p.is_approved && p.is_flagged && <TextButton disabled={busy} onClick={() => decide("posts", p.id, true)}>Keep</TextButton>}{toggle("posts", p.id, p.is_approved)}</span> },
          ]} />
        )}
        {tab === "comments" && (
          <Table rows={data.comments} rowKey={(c) => c.id} empty="No comments." columns={[
            { head: "Comment", cell: (c) => <>{c.body}<span className="block text-taupe">{c.author}, {formatDate(c.created_at)}</span></> },
            { head: "On", cell: (c) => <span className="line-clamp-2 max-w-xs text-taupe">{c.post_caption}</span> },
            { head: "Status", cell: (c) => <Status value={c.is_hidden ? "hidden" : "visible"} /> },
            { head: "", cell: (c) => toggle("comments", c.id, !c.is_hidden) },
          ]} />
        )}
        {tab === "reviews" && (
          <Table rows={data.reviews} rowKey={(r) => r.id} empty="No reviews." columns={[
            { head: "Review", cell: (r) => <span className="block max-w-lg"><StarRating rating={r.rating} /><span className="block font-medium">{r.title}</span>{r.body}{r.photos.length > 0 && <span className="mt-2 flex gap-2">{r.photos.map((u) => <img key={u} src={mediaUrl(u)} alt="" className="h-16 w-12 object-cover" />)}</span>}<span className="block text-taupe">{r.author}, {formatDate(r.created_at)}</span></span> },
            { head: "Product", cell: (r) => r.product_name },
            { head: "Status", cell: (r) => <Status value={r.is_approved ? "visible" : "hidden"} /> },
            { head: "", cell: (r) => toggle("reviews", r.id, r.is_approved) },
          ]} />
        )}
      </Panel>
    </>
  );
};
