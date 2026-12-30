import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X, ZoomIn } from "lucide-react";
import { mediaUrl } from "../../lib/api";
import type { Product, ProductImage } from "../../types";
import { useDialog } from "../ui/Modal";

export const Gallery: React.FC<{ product: Product; color: string }> = ({ product, color }) => {
  const matching = product.images.filter((i) => !i.color || i.color.toLowerCase() === color.toLowerCase());
  const images = matching.length ? matching : product.images;
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const video = product.video_url;
  const count = images.length + (video ? 1 : 0);
  const showingVideo = !!video && index === images.length;

  useEffect(() => setIndex(0), [product.id, color]);
  const image: ProductImage | undefined = images[Math.min(index, images.length - 1)];

  return (
    <div className="grid gap-3 lg:grid-cols-[5rem_1fr]">
      {count > 1 && (
        <div className="order-2 flex gap-2 lg:order-1 lg:flex-col">
          {images.map((img, i) => (
            <button key={img.id} onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1} of ${images.length}`} aria-pressed={i === index} className={`aspect-[3/4] w-16 overflow-hidden border-b-2 lg:w-full ${i === index ? "border-obsidian" : "border-transparent opacity-70 hover:opacity-100"}`}>
              <img src={mediaUrl(img.url)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
          {video && (
            <button onClick={() => setIndex(images.length)} aria-label="Play the video" aria-pressed={showingVideo} className="flex aspect-[3/4] w-16 items-center justify-center bg-cream lg:w-full">
              <Play className="h-5 w-5" strokeWidth={1.4} />
            </button>
          )}
        </div>
      )}
      <div className={`order-1 lg:order-2 ${count > 1 ? "" : "lg:col-span-2"}`}>
        {showingVideo ? (
          <video src={mediaUrl(video)} controls autoPlay muted playsInline className="aspect-[3/4] w-full bg-obsidian object-contain" />
        ) : (
          image && <HoverZoom src={mediaUrl(image.url)} alt={image.alt_text || product.name} onOpen={() => setZoomed(true)} />
        )}
      </div>
      {zoomed && <Lightbox images={images} index={Math.min(index, images.length - 1)} setIndex={setIndex} onClose={() => setZoomed(false)} name={product.name} />}
    </div>
  );
};

/** With a mouse the photo magnifies under the pointer; a click or tap opens it full screen. */
const HoverZoom: React.FC<{ src: string; alt: string; onOpen: () => void }> = ({ src, alt, onOpen }) => {
  const img = useRef<HTMLImageElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !img.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    img.current.style.transformOrigin = `${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`;
    img.current.style.transform = "scale(2)";
  };
  return (
    <button
      onClick={onOpen}
      onPointerMove={move}
      onPointerLeave={() => img.current && (img.current.style.transform = "")}
      aria-label="View the photo full screen"
      className="group relative block aspect-[3/4] w-full cursor-zoom-in overflow-hidden bg-cream"
    >
      <img ref={img} src={src} alt={alt} {...{ fetchpriority: "high" }} className="h-full w-full object-cover transition-transform duration-200" />
      <span className="absolute bottom-3 right-3 bg-ivory p-2.5 lg:hidden">
        <ZoomIn className="h-4 w-4" strokeWidth={1.5} />
      </span>
    </button>
  );
};

const Lightbox: React.FC<{ images: ProductImage[]; index: number; setIndex: (i: number) => void; onClose: () => void; name: string }> = ({ images, index, setIndex, onClose, name }) => {
  const ref = useDialog(true, onClose);
  const [large, setLarge] = useState(false);
  const step = (by: number) => {
    setLarge(false);
    setIndex((index + by + images.length) % images.length);
  };
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`Photos of ${name}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
      className="fixed inset-0 z-[85] flex flex-col bg-ivory focus:outline-none"
    >
      <div className="flex items-center justify-between px-4 py-2">
        <span className="text-sm text-taupe">
          {index + 1} of {images.length}
        </span>
        <button onClick={onClose} aria-label="Close photos" className="p-3">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <button onClick={() => setLarge(!large)} aria-label={large ? "Zoom out" : "Zoom in"} className={`flex min-h-full items-center justify-center ${large ? "w-[220%] cursor-zoom-out sm:w-[150%]" : "h-full w-full cursor-zoom-in"}`}>
          <img src={mediaUrl(images[index].url)} alt={images[index].alt_text || name} className={large ? "w-full" : "max-h-full max-w-full object-contain"} />
        </button>
      </div>
      {images.length > 1 && (
        <div className="flex justify-center gap-4 py-3">
          <button onClick={() => step(-1)} aria-label="Previous photo" className="p-3">
            <ChevronLeft className="h-6 w-6" strokeWidth={1.3} />
          </button>
          <button onClick={() => step(1)} aria-label="Next photo" className="p-3">
            <ChevronRight className="h-6 w-6" strokeWidth={1.3} />
          </button>
        </div>
      )}
    </div>
  );
};
