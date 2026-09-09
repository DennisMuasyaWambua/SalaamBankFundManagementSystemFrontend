export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden lg:flex flex-col justify-between p-12 text-[#dce9e7] bg-linear-to-b from-nav to-nav-deep">
        <div>
          <div className="font-extrabold text-2xl tracking-[2px]">SALAAM</div>
          <small className="block text-[#c7d1cf] text-[10px] tracking-[1.5px] mt-1">
            INVESTMENT BANK • FUND MANAGEMENT
          </small>
        </div>

        <div className="max-w-[430px]">
          <h2 className="text-[26px] leading-tight font-semibold text-white m-0">
            Integrated, Shariah-compliant fund management.
          </h2>
          <p className="text-[13px] text-[#a9c2be] mt-4">
            Clients, portfolios, IPS mandates, Sukuk, property, placements and private financing —
            with maker, checker and approver retained on every transaction.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-[#1d4f49] pt-6">
            {[
              ["KSh 2.14B", "Assets under management"],
              ["14", "Active portfolios"],
              ["99.4%", "Shariah compliant"],
            ].map(([value, label]) => (
              <div key={label}>
                <div className="text-lg font-bold text-white">{value}</div>
                <div className="text-[10px] text-[#89aaa5] uppercase tracking-wide mt-1">
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[10px] text-[#7ea09b] m-0">
          Authorised staff only. All activity is recorded in the audit trail.
        </p>
      </section>

      <section className="flex items-center justify-center p-6 bg-bg">
        <div className="w-full max-w-[400px]">{children}</div>
      </section>
    </div>
  );
}
