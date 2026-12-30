import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { fadeUp } from "../../lib/motion";

export const SectionHead: React.FC<{ title: string; note?: string; linkTo?: string; linkLabel?: string }> = ({ title, note, linkTo, linkLabel }) => (
  <motion.div {...fadeUp} className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 sm:mb-10">
    <div className="max-w-xl">
      <h2 className="text-3xl sm:text-[2.75rem] sm:leading-[1.1]">{title}</h2>
      {note && <p className="mt-2 text-taupe">{note}</p>}
    </div>
    {linkTo && (
      <Link to={linkTo} className="link-line text-sm font-medium">
        {linkLabel}
      </Link>
    )}
  </motion.div>
);

export const PageHead: React.FC<{ title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-6 pb-8 pt-10 sm:pb-10 sm:pt-14">
    <div className="max-w-2xl">
      <h1 className="text-4xl sm:text-5xl lg:text-6xl">{title}</h1>
      {children && <div className="mt-4 max-w-xl text-taupe">{children}</div>}
    </div>
    {action}
  </div>
);
