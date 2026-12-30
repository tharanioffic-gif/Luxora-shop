import React, { useId } from "react";
import { ImagePlus } from "lucide-react";

/** The server checks type and size again; this only gives a quicker answer. */
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const MAX_PHOTO_MB = 5;

export const PhotoPicker: React.FC<{ label: string; hint?: string; disabled?: boolean; onPick: (file: File) => void; onReject: (reason: string) => void }> = ({
  label,
  hint = `JPEG, PNG or WebP, up to ${MAX_PHOTO_MB} MB`,
  disabled,
  onPick,
  onReject,
}) => {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`flex flex-col items-center justify-center gap-2 border border-dashed border-taupe/60 px-6 py-8 text-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-gold-dark ${disabled ? "opacity-50" : "cursor-pointer hover:border-obsidian hover:bg-cream"}`}
    >
      <ImagePlus className="h-6 w-6" strokeWidth={1.25} />
      <span>{label}</span>
      <span className="text-sm text-taupe">{hint}</span>
      <input
        id={id}
        type="file"
        accept={PHOTO_TYPES}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!PHOTO_TYPES.split(",").includes(file.type)) onReject("Choose a JPEG, PNG or WebP photo.");
          else if (file.size > MAX_PHOTO_MB * 1024 * 1024) onReject(`That photo is over ${MAX_PHOTO_MB} MB. Choose a smaller one.`);
          else onPick(file);
        }}
      />
    </label>
  );
};
