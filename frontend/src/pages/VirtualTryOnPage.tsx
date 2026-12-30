import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import { api, mediaUrl } from "../lib/api";
import { formatDate, formatINR } from "../lib/format";
import { useAction, useApi, useTitle } from "../lib/hooks";
import { useToast } from "../context/ToastContext";
import type { Product } from "../types";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Checkbox } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { PhotoPicker } from "../components/ui/PhotoPicker";
import { ProductGrid } from "../components/ui/ProductCard";
import { PageHead } from "../components/ui/Section";
import { PageLoader, Skeleton } from "../components/ui/Skeleton";

interface Job {
  id: string;
  product_id: string | null;
  product_name: string;
  product_slug: string | null;
  photo_path: string;
  result_image_url: string | null;
  status: "processing" | "completed" | "failed";
  error_message: string | null;
  is_saved: boolean;
  created_at: string;
}

export const VirtualTryOnPage: React.FC = () => {
  useTitle("Virtual try-on");
  const { data: status, error, reload } = useApi<{ configured: boolean; message: string | null }>("/ai/try-on/status");
  const { data: jobs, setData: setJobs } = useApi<Job[]>("/ai/try-on/jobs");

  // Ask the server about unfinished previews; it checks with the provider.
  const pending = jobs?.filter((j) => j.status === "processing").map((j) => j.id).join(",") ?? "";
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => {
      for (const jobId of pending.split(","))
        api.get<Job>(`/ai/try-on/jobs/${jobId}`).then(
          (job) => job.status !== "processing" && setJobs((list) => list.map((j) => (j.id === job.id ? job : j))),
          () => undefined,
        );
    }, 4000);
    return () => clearInterval(id);
  }, [pending, setJobs]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!status || !jobs) return <PageLoader />;

  return (
    <div className="page">
      <PageHead title="Try it on">Choose a piece, add a photo of yourself, and see the two together. Previews are made by an AI model, so treat them as an impression.</PageHead>
      {status.configured ? (
        <NewJob onCreated={(job) => setJobs((list) => [job, ...list])} />
      ) : (
        <div role="status" className="border-l-2 border-gold bg-cream p-6 sm:p-8">
          <h2 className="mb-2 text-2xl">Try-on is not switched on yet</h2>
          <p className="max-w-2xl text-charcoal">{status.message}</p>
          <p className="mt-4 text-taupe">
            Until then, the <Link to="/outfit-builder" className="underline">outfit builder</Link> and the size finder on each piece can help you decide.
          </p>
        </div>
      )}

      <section className="mt-16">
        <h2 className="mb-6 text-3xl">Your looks</h2>
        {jobs.length ? (
          <ul className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} onSaved={() => setJobs((l) => l.map((j) => (j.id === job.id ? { ...j, is_saved: true } : j)))} onDeleted={() => setJobs((l) => l.filter((j) => j.id !== job.id))} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No looks yet" description="Finished previews appear here. Only you can see them, and you can delete them at any time." />
        )}
      </section>
    </div>
  );
};

const NewJob: React.FC<{ onCreated: (job: Job) => void }> = ({ onCreated }) => {
  const [params] = useSearchParams();
  const { showToast } = useToast();
  const { busy, run } = useAction();
  const { data } = useApi<{ items: Product[] }>("/catalog/products?in_stock=true&sort=popular&page_size=120");
  const garments = data?.items.filter((p) => p.outfit_slot !== "accessory") ?? [];
  const [productId, setProductId] = useState(params.get("product") ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    if (!photo) return setPreview("");
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const submit = () =>
    run(async () => {
      const body = new FormData();
      body.append("product_id", productId);
      body.append("photo", photo!);
      onCreated(await api.upload<Job>("/ai/try-on", body));
      setPhoto(null);
    }, "Your preview is being made.");

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
      <section>
        <h2 className="mb-4 text-2xl">Your photo</h2>
        {preview ? (
          <div className="relative">
            <img src={preview} alt="The photo you chose" className="max-h-[32rem] w-full bg-cream object-contain" />
            <button onClick={() => setPhoto(null)} aria-label="Remove the photo" className="absolute right-0 top-0 bg-ivory p-3">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <PhotoPicker label="Choose a photo of yourself" hint="Stand facing the camera, in good light. JPEG, PNG or WebP, up to 5 MB" onPick={setPhoto} onReject={(m) => showToast(m, "error")} />
        )}
        <div className="mt-5">
          <Checkbox
            checked={consent}
            onChange={setConsent}
            label={
              <>
                This is a photo of me, or of an adult who agreed. It may be sent to the try-on provider. <Link to="/privacy" className="underline">How we handle photos</Link>
              </>
            }
          />
        </div>
        <button disabled={busy || !photo || !productId || !consent} onClick={submit} className="btn-luxury mt-5 w-full">
          {busy ? "Sending…" : "Make the preview"}
        </button>
      </section>
      <section>
        <h2 className="mb-4 text-2xl">The piece</h2>
        <ul className="grid max-h-[40rem] grid-cols-3 gap-x-2 gap-y-5 overflow-y-auto p-1 sm:grid-cols-4">
          {!data && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[3/4]" />)}
          {garments.map((p) => (
            <li key={p.id}>
              <button aria-pressed={p.id === productId} onClick={() => setProductId(p.id)} className="w-full text-left">
                <img src={mediaUrl(p.images[0]?.url)} alt="" loading="lazy" className={`aspect-[3/4] w-full object-cover ${p.id === productId ? "outline outline-2 outline-offset-2 outline-obsidian" : ""}`} />
                <span className="mt-2 block text-sm leading-snug">{p.name}</span>
                <span className="block text-sm text-taupe">{formatINR(p.effective_price)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

/** The uploaded photo is private, so it is fetched with the sign-in token instead of a plain image address. */
const PrivatePhoto: React.FC<{ path: string }> = ({ path }) => {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made = "";
    let live = true;
    api.blob(path).then(
      (blob) => {
        if (live) setUrl((made = URL.createObjectURL(blob)));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  if (failed) return <div className="flex aspect-[3/4] items-center justify-center bg-cream text-sm text-taupe">Photo unavailable</div>;
  return url ? <img src={url} alt="Your photo" className="aspect-[3/4] w-full object-cover" /> : <Skeleton className="aspect-[3/4]" />;
};

const JobCard: React.FC<{ job: Job; onSaved: () => void; onDeleted: () => void }> = ({ job, onSaved, onDeleted }) => {
  const { busy, run } = useAction();
  const [showOriginal, setShowOriginal] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [combos, setCombos] = useState(false);
  const done = job.status === "completed" && job.result_image_url;
  return (
    <li>
      {done && !showOriginal ? <img src={mediaUrl(job.result_image_url)} alt={`Preview of you in the ${job.product_name}`} className="aspect-[3/4] w-full object-cover" /> : <PrivatePhoto path={job.photo_path} />}
      <h3 className="mt-3 font-sans text-lg tracking-normal">{job.product_slug ? <Link to={`/product/${job.product_slug}`} className="hover:text-gold-dark">{job.product_name}</Link> : job.product_name}</h3>
      <p role="status" className={job.status === "failed" ? "text-clay" : "text-taupe"}>
        {job.status === "processing" ? "Making your preview. This usually takes under a minute." : job.status === "failed" ? job.error_message || "The preview could not be made." : `${job.is_saved ? "Saved" : "Made"} ${formatDate(job.created_at)}`}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
        {done && !job.is_saved && (
          <button disabled={busy} onClick={() => run(async () => { await api.post(`/ai/try-on/jobs/${job.id}/save`); onSaved(); }, "Look saved.")} className="underline underline-offset-4">
            Save this look
          </button>
        )}
        {done && (
          <button onClick={() => setShowOriginal(!showOriginal)} className="underline underline-offset-4">
            {showOriginal ? "Show the preview" : "Show my photo"}
          </button>
        )}
        {job.product_slug && (
          <button onClick={() => setCombos(true)} className="underline underline-offset-4">
            What goes with it
          </button>
        )}
        <button onClick={() => setConfirming(true)} className="text-taupe underline underline-offset-4">
          Delete
        </button>
      </div>
      <Modal open={combos} onClose={() => setCombos(false)} title={`With the ${job.product_name}`} maxWidth="max-w-4xl">
        <Combinations slug={job.product_slug!} />
      </Modal>
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Delete this look?">
        <p className="mb-6">Your photo and the preview will be removed for good.</p>
        <button disabled={busy} onClick={() => run(async () => { await api.del(`/ai/try-on/jobs/${job.id}`); onDeleted(); }, "Photo and preview deleted.")} className="btn-luxury">
          Delete for good
        </button>
      </Modal>
    </li>
  );
};

const Combinations: React.FC<{ slug: string }> = ({ slug }) => {
  const { data } = useApi<{ product: Product; complete_the_look: Product[] }>(`/catalog/products/${slug}`);
  if (!data) return <Skeleton className="h-64" />;
  return (
    <>
      <ProductGrid products={data.complete_the_look} />
      <Link to={`/outfit-builder?pieces=${[data.product, ...data.complete_the_look].map((p) => p.id).join(",")}`} className="btn-luxury mt-8">
        Open as an outfit
      </Link>
    </>
  );
};
