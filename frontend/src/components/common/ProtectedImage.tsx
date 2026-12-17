import React, { useEffect, useState } from "react";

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

interface ProtectedMediaButtonProps {
  url: string;
  className?: string;
  children: React.ReactNode;
}

export function ProtectedMediaButton({ url, className, children }: ProtectedMediaButtonProps) {
  const handleOpen = async () => {
    if (isExternalUrl(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const res = await api.get<Blob>(toProtectedApiPath(url), { responseType: "blob" });
      const blobUrl = URL.createObjectURL(res.data);
      window.open(blobUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      // Handled gracefully if missing or forbidden
    }
  };

  return (
    <button type="button" onClick={() => void handleOpen()} className={className}>
      {children}
    </button>
  );
}
