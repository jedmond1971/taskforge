export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // zinc-950 on purpose: the dark logo PNG has this near-black baked in, so a
  // token background would show the image edges.
  return (
    <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 flex items-center justify-center overflow-y-auto">
      {children}
    </div>
  );
}
