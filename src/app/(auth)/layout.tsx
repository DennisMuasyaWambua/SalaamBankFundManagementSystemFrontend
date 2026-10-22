import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden lg:flex flex-col justify-between p-12 text-nav-text bg-linear-to-b from-nav to-nav-deep">
        <div>
          <Image
            src="/salaam-logo.png"
            alt="Salaam Investment Bank"
            width={400}
            height={154}
            className="h-12 w-auto rounded"
            priority
          />
          <small className="block text-nav-muted text-[10px] tracking-[1.5px] mt-2">
            FUND MANAGEMENT
          </small>
        </div>

        <div className="max-w-[430px]">
          <h2 className="text-[26px] leading-tight font-semibold text-white m-0">
            Integrated, Shariah-compliant fund management.
          </h2>
         
        
        </div>

        <p className="text-[10px] text-nav-muted m-0">
          Authorised staff only. All activity is recorded in the audit trail.
        </p>
      </section>

      <section className="flex items-center justify-center p-6 bg-bg">
        <div className="w-full max-w-[400px]">{children}</div>
      </section>
    </div>
  );
}
