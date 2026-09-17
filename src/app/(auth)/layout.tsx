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
