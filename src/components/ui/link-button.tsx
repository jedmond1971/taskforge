"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import type { VariantProps } from "class-variance-authority";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A navigation link styled as a button. Rendering a <Link> through
// <Button render={...}> gives it role="button" (and a Base UI console error),
// so screen readers announce a link as a button; this keeps it a real link.
// It is a client component because buttonVariants lives in a client module,
// which Server Components cannot call directly.
export function LinkButton({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
