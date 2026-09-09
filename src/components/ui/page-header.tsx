import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap gap-3 justify-between items-center mb-5">
      <div>
        <h1 className="m-0 text-[25px] font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1.5 mb-0 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex gap-2 items-center">{actions}</div> : null}
    </header>
  );
}
