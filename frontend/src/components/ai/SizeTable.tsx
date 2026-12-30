import React from "react";
import type { SizeChartRow } from "../../types";

export const SizeTable: React.FC<{ rows: SizeChartRow[]; highlight?: string }> = ({ rows, highlight }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[30rem] text-left text-[15px] tabular-nums">
      <caption className="pb-2 text-left text-sm text-taupe">Body measurements in centimetres, weight in kilograms</caption>
      <thead className="border-b border-obsidian">
        <tr>
          {["Size", "Chest", "Waist", "Hip", "Height", "Weight"].map((h) => (
            <th key={h} scope="col" className="py-2.5 pr-4 font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.size} className={`border-b border-beige ${r.size === highlight ? "bg-gold/25" : ""}`}>
            <th scope="row" className="py-2.5 pl-1 pr-4 font-medium">
              {r.size}
            </th>
            {[r.chest, r.waist, r.hip, r.height, r.weight].map((range, i) => (
              <td key={i} className="py-2.5 pr-4">
                {range[0]}–{range[1]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
