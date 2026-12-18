import Link from "next/link";


export default function RegisterPage() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 sm:px-6">
      <div className="relative w-full max-w-md bg-surface  rounded-xl p-6 sm:p-8 shadow-2xl">
        <div
          className="absolute top-0 rounded-sm"
          style={{
            left: "10%",
            right: "10%",
            height: "1px",
            background: "linear-gradient(90deg, transparent, rgba(240,90,40,0.55), transparent)",
          }}
        />
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold text-foreground">
            Account Registration Unavailable
          </h1>
          <p className="text-muted-foreground text-sm">
            Account creation is managed by your administrator.
            Please contact them to request access.
          </p>
          <Link
            href="/login"
            className="inline-block text-sm text-primary hover:text-primary/80 font-medium underline underline-offset-4"
          >
            Return to login
          </Link>
        </div>
      </div>
    </div>
  );
}
