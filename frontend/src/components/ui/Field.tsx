import React, { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

interface Common {
  label: string;
  hint?: React.ReactNode;
  className?: string;
}

const Wrap: React.FC<Common & { id: string; children: React.ReactNode }> = ({ label, hint, className = "", id, children }) => (
  <div className={className}>
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
      {label}
    </label>
    {children}
    {hint && (
      <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-taupe">
        {hint}
      </p>
    )}
  </div>
);

export const TextField: React.FC<Common & Omit<React.InputHTMLAttributes<HTMLInputElement>, "className">> = ({ label, hint, className, ...input }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = input.type === "password";
  return (
    <Wrap {...{ label, hint, className, id }}>
      <div className="relative">
        <input
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...input}
          type={isPassword && shown ? "text" : input.type}
          className={`input-luxury ${isPassword ? "pr-12" : ""}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 px-3.5 text-taupe hover:text-obsidian"
            aria-label={shown ? "Hide password" : "Show password"}
          >
            {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
    </Wrap>
  );
};

export const TextArea: React.FC<Common & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "className">> = ({ label, hint, className, ...input }) => {
  const id = useId();
  return (
    <Wrap {...{ label, hint, className, id }}>
      <textarea id={id} rows={4} aria-describedby={hint ? `${id}-hint` : undefined} {...input} className="input-luxury" />
    </Wrap>
  );
};

export const SelectField: React.FC<Common & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "className">> = ({ label, hint, className, children, ...input }) => {
  const id = useId();
  return (
    <Wrap {...{ label, hint, className, id }}>
      <select id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} className="input-luxury h-[50px]">
        {children}
      </select>
    </Wrap>
  );
};

export const Checkbox: React.FC<{ label: React.ReactNode; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }> = ({
  label,
  checked,
  onChange,
  disabled,
}) => (
  <label className="flex min-h-[2.25rem] cursor-pointer items-center gap-3 text-[15px]">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-[18px] w-[18px] shrink-0 accent-obsidian" />
    <span>{label}</span>
  </label>
);
