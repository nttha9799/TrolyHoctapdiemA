import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-primary/35 bg-primary/15 text-primary dark:border-primary/45 dark:bg-primary/25 dark:text-pink-100",
        secondary: "border-border bg-secondary text-secondary-foreground",
        outline: "border-border bg-card text-foreground",
        destructive:
          "border-red-300 bg-red-100 text-red-800 dark:border-red-600/80 dark:bg-red-900/80 dark:text-red-50",
        success:
          "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-600/80 dark:bg-emerald-900/80 dark:text-emerald-50",
        warning:
          "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-600/80 dark:bg-amber-900/80 dark:text-amber-50",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
