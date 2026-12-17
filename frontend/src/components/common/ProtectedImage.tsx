import React, { useEffect, useState } from "react";

import { Modal } from "@/components/common/Modal";
import { api } from "@/services/api";
import { cn } from "@/utils/cn";

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("blob:");
}

function toProtectedApiPath(url: string): string {
  if (url.startsWith("/api/v1/")) {
    return url.slice("/api/v1".length);
  }
  return url.startsWith("/") ? url : `/${url}`;
}

interface ProtectedImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string | null | undefined;
  fallbackText?: string;
}

export function ProtectedImage({
  src,
  alt,
  className,
  fallbackText = "Không thể tải ảnh",
  ...rest
}: ProtectedImageProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string>("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!src) {
      setResolvedSrc("");
      setFailed(false);
      return;
    }

    if (isExternalUrl(src)) {
      setResolvedSrc(src);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setFailed(false);

    void api
      .get<Blob>(toProtectedApiPath(src), { responseType: "blob" })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setResolvedSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSrc("");
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-lg border border-dashed border-border bg-slate-50 p-3 text-center text-[11px] text-muted-foreground",
          className,
        )}
      >
        {fallbackText}
      </div>
    );
  }

  if (!resolvedSrc) {
    return <div className={cn("animate-pulse rounded-lg bg-slate-100", className)} aria-label={alt} />;
  }

  return <img src={resolvedSrc} alt={alt} className={className} {...rest} />;
}

interface ImageLightboxModalProps {
  open: boolean;
  imageUrl: string | null;
  title?: string;
  onClose: () => void;
}

export function ImageLightboxModal({
  open,
  imageUrl,
  title = "Xem chi tiết hình ảnh",
  onClose,
}: ImageLightboxModalProps) {
  return (
    <Modal open={open && Boolean(imageUrl)} onClose={onClose} size="xl" title={title}>
      {imageUrl ? (
        <div className="flex items-center justify-center rounded-xl bg-slate-950/5 p-2">
          <ProtectedImage
            src={imageUrl}
            alt={title}
            className="max-h-[75vh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
      ) : null}
    </Modal>
  );
}
