import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface TenantModulePlaceholderPageProps {
  title: string;
  description: string;
  endpointHint: string;
}

export function TenantModulePlaceholderPage({
  title,
  description,
  endpointHint,
}: TenantModulePlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>

        <Button variant="outline" size="sm" asChild>
          <Link to="/tenant/overview">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Trang chủ phòng trọ</span>
          </Link>
        </Button>
      </div>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle>Phân hệ Cổng Khách thuê</CardTitle>
          <CardDescription>
            Đã kết nối khung điều hướng desktop & mobile cho tính năng này.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Endpoint Backend:{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
            {endpointHint}
          </code>
        </CardContent>
      </Card>
    </div>
  );
}
