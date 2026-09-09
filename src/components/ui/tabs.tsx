"use client";

import { useState } from "react";

export function TabBar({
  tabs,
  onChange,
}: {
  tabs: string[];
  onChange?: (tab: string) => void;
}) {
  const [active, setActive] = useState(tabs[0]);
  return (
    <div className="flex gap-1 border-b border-line mb-4 overflow-x-auto">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          className="tab-btn whitespace-nowrap"
          data-active={tab === active}
          onClick={() => {
            setActive(tab);
            onChange?.(tab);
          }}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
