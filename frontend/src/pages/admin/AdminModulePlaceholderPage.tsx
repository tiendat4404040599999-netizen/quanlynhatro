import { ArrowLeft, Layers } from "lucide-react";
import { Link } from "react-router-dom";

import { StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/stores/authStore";

interface AdminModulePlaceholderPageProps {
  title: string;
  description: string;
  endpointHint: string;
}

export function AdminModulePlaceholderPage({
  title,
  description,
  endpointHint,
}: AdminModulePlaceholderPageProps) {
  const { user, selectedPropertyId, properties } = useAuth();
  const scopeName =
    selectedPropertyId === null
      ? "Tất cả khu trọ"
      : properties.find((p) => p.id === selectedPropertyId)?.name ?? `Khu trọ #${selectedPropertyId}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            {user?.role ? <StatusBadge status={user.role} showDot={false} /> : null}
          </div>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>

        <Button variant="outline" asChild>
          <Link to="/admin/dashboard">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Về tổng quan</span>
          </Link>
        </Button>
      </div>

      <Card className="shadow-xs">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <CardTitle>Sẵn sàng tích hợp nghiệp vụ chi tiết</CardTitle>
          </div>
          <CardDescription>
            Phạm vi khu trọ đang chọn: <strong className="text-foreground">{scopeName}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            API Backend tương ứng đã hoàn thiện tại{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              {endpointHint}
            </code>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
