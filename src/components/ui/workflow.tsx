export function Workflow({ steps }: { steps: string[] }) {
  return (
    <ol className="grid grid-cols-4 xl:grid-cols-8 gap-2 list-none p-0 m-0">
      {steps.map((step, index) => (
        <li key={step} className="text-center text-[10px] text-muted relative">
          <span className="w-7 h-7 rounded-full bg-[#1b786b] text-white flex items-center justify-center mx-auto mb-1.5 font-bold">
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}
