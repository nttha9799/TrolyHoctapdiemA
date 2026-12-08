"use client";

import React, { useEffect, useState } from "react";
import { ImageOff, ZoomIn } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getSnapshotBlob } from "@/lib/db/dexie";
import { cn } from "@/lib/utils";

export interface ClarifySnapshotPreviewProps {
  snapshotId: string;
  alt?: string;
  className?: string;
}

/**
 * Hydrates a Clarify snapshot from Dexie cache first, falling back to `/api/drive/file/[id]`.
 */
export function ClarifySnapshotPreview({
  snapshotId,
  alt = "Ảnh vùng tài liệu đính kèm",
  className,
}: ClarifySnapshotPreviewProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setLoading(true);
    setFailed(false);
    setSrc(null);

    async function hydrate() {
      try {
        const cached = await getSnapshotBlob(snapshotId);
        if (!active) return;

        if (cached) {
          objectUrl = URL.createObjectURL(cached.blob);
          setSrc(objectUrl);
          setLoading(false);
          return;
        }
      } catch {
        // Ignore IndexedDB read failures and fall back to Drive proxy
      }

      if (active) {
        setSrc(`/api/drive/file/${encodeURIComponent(snapshotId)}`);
        setLoading(false);
      }
    }

    void hydrate();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [snapshotId]);

  if (loading) {
    return <Skeleton className={cn("h-28 w-44 rounded-xl", className)} />;
  }

  if (failed || !src) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground",
          className
        )}
      >
        <ImageOff className="h-4 w-4 shrink-0" />
        <span>Không thể tải ảnh snapshot offline/Drive</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        aria-label={`Phóng to ${alt}`}
        className={cn(
          "group relative inline-flex overflow-hidden rounded-xl border border-border bg-muted/30 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
      >
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className="max-h-40 w-auto max-w-full object-contain"
        />
        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-medium text-white opacity-90 transition-opacity group-hover:opacity-100">
          <ZoomIn className="h-3.5 w-3.5" />
          Phóng to
        </span>
      </button>

      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{alt}</DialogTitle>
          </DialogHeader>
          <div className="mt-3 flex justify-center overflow-hidden rounded-xl border border-border bg-muted/30 p-2">
            <img
              src={src}
              alt={alt}
              className="max-h-[70dvh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
