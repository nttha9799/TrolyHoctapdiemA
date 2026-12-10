"use client";

import * as React from "react";
import { X } from "lucide-react";
import { useMobileBackDismiss } from "@/hooks/useMobileBackDismiss";
import { cn } from "@/lib/utils";

interface DialogContextValue {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titleId: string;
  descriptionId: string;
  hasDescription: boolean;
  setHasDescription: (val: boolean) => void;
}

const DialogContext = React.createContext<DialogContextValue | null>(null);

function useDialogContext() {
  const ctx = React.useContext(DialogContext);
  if (!ctx) {
    throw new Error("Dialog components must be used within <Dialog>");
  }
  return ctx;
}

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

export function Dialog({ open, onOpenChange, children }: DialogProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();
  const [hasDescription, setHasDescription] = React.useState(false);

  useMobileBackDismiss(open, () => onOpenChange(false));

  const value = React.useMemo(
    () => ({
      open,
      onOpenChange,
      titleId,
      descriptionId,
      hasDescription,
      setHasDescription,
    }),
    [open, onOpenChange, titleId, descriptionId, hasDescription]
  );

  return <DialogContext.Provider value={value}>{children}</DialogContext.Provider>;
}

export interface DialogContentProps extends React.HTMLAttributes<HTMLDivElement> {
  hideCloseButton?: boolean;
}

function splitDialogWidthClasses(className?: string): {
  desktopMaxWidth: string;
  innerClassName: string;
} {
  if (!className) {
    return { desktopMaxWidth: "md:max-w-[520px] lg:max-w-[560px]", innerClassName: "" };
  }

  let desktopMaxWidth = "md:max-w-[520px] lg:max-w-[560px]";
  const innerTokens: string[] = [];

  for (const token of className.split(/\s+/).filter(Boolean)) {
    if (/^(?:sm:|md:)?max-w-/.test(token)) {
      if (token === "max-w-xl" || token === "sm:max-w-xl" || token === "md:max-w-xl") {
        desktopMaxWidth = "md:max-w-xl";
      } else if (token === "max-w-2xl" || token === "sm:max-w-2xl" || token === "md:max-w-2xl") {
        desktopMaxWidth = "md:max-w-[560px] lg:max-w-2xl";
      } else if (token === "max-w-3xl" || token === "sm:max-w-3xl" || token === "md:max-w-3xl") {
        desktopMaxWidth = "md:max-w-[640px] lg:max-w-3xl";
      } else if (token === "max-w-4xl" || token === "sm:max-w-4xl" || token === "md:max-w-4xl") {
        desktopMaxWidth = "md:max-w-[700px] lg:max-w-4xl";
      } else if (token === "max-w-md" || token === "sm:max-w-md" || token === "md:max-w-md") {
        desktopMaxWidth = "md:max-w-[460px] lg:max-w-[480px]";
      }
      // Keep Mobile (< 768px) full width; render as sleek right drawer from md (768px) up
      continue;
    }
    if (/^lg:max-w-/.test(token)) {
      desktopMaxWidth = token.replace(/^lg:/, "md:");
      continue;
    }
    innerTokens.push(token);
  }

  return { desktopMaxWidth, innerClassName: innerTokens.join(" ") };
}

export const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  function DialogContent({ className, children, hideCloseButton = false, ...props }, ref) {
    const { open, onOpenChange, titleId, descriptionId, hasDescription } = useDialogContext();
    const dialogRef = React.useRef<HTMLDialogElement | null>(null);
    const pointerStartedOutsideRef = React.useRef(false);

    React.useEffect(() => {
      const el = dialogRef.current;
      if (!el) return;

      if (open) {
        if (!el.open) {
          try {
            el.showModal();
          } catch {
            // Fallback if showModal fails in an unusual DOM state
          }
        }
      } else if (el.open) {
        el.close();
      }
    }, [open]);

    const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
      e.preventDefault();
      onOpenChange(false);
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
      pointerStartedOutsideRef.current = e.target === dialogRef.current;
    };

    const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target === dialogRef.current && pointerStartedOutsideRef.current) {
        onOpenChange(false);
      }
      pointerStartedOutsideRef.current = false;
    };

    const { desktopMaxWidth, innerClassName } = splitDialogWidthClasses(className);

    return (
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        onCancel={handleCancel}
        onPointerDown={handlePointerDown}
        onClick={handleBackdropClick}
        className={cn(
          "fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none overflow-hidden overscroll-none touch-pan-y rounded-none border-0 bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px] md:left-auto md:right-0 md:rounded-l-2xl md:border-l md:border-border",
          desktopMaxWidth,
          !open && "hidden"
        )}
      >
        <div
          ref={ref}
          className={cn(
            "relative flex h-full w-full min-w-0 max-w-full flex-col overflow-y-auto p-5 sm:p-6",
            innerClassName,
            "overflow-x-hidden overscroll-y-contain overscroll-x-none touch-pan-y"
          )}
          {...props}
        >
          {!hideCloseButton && (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Đóng hộp thoại"
              className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          {children}
        </div>
      </dialog>
    );
  }
);

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1.5 pr-10 text-left", className)} {...props} />;
}

export function DialogTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  const { titleId } = useDialogContext();
  return (
    <h2
      id={titleId}
      className={cn("font-heading text-[20px] font-bold leading-snug text-foreground", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  const { descriptionId, setHasDescription } = useDialogContext();

  React.useEffect(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);

  return (
    <p id={descriptionId} className={cn("text-[15px] text-muted-foreground", className)} {...props} />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}
