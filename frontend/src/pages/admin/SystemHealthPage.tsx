import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useHealthCheck } from "@/hooks/useHealthCheck";
import { API_BASE_URL, BACKEND_DOCS_URL } from "@/services/apiClient";
import { useAppStore } from "@/stores/appStore";
import { formatDateTimeVN } from "@/utils/formatters";

const RBAC_ROLES = [
  {
    code: "LANDLORD",
    title: "Chủ trọ (Toàn quyền)",
    scope: "Toàn bộ cơ sở nhà trọ, cấu hình giá dịch vụ, tài khoản VietQR, phân quyền nhân viên và báo cáo tài chính.",
  },
  {
    code: "STAFF",
    title: "Nhân viên vận hành",
    scope: "Giới hạn nghiêm ngặt theo danh sách cơ sở được phân công: phòng, bàn giao tài sản, hợp đồng, điện-nước, thu tiền và xử lý ticket.",
  },
  {
    code: "TENANT",
    title: "Khách thuê (Cổng tự phục vụ)",
    scope: "Chỉ truy cập Cổng Khách thuê: xem hợp đồng, chỉ số điện-nước, hóa đơn VietQR và gửi yêu cầu sửa chữa.",
  },
] as const;

const CORE_MODULES = [
  {
    name: "Đa nhà trọ & Phòng",
    detail: "Cơ sở, tầng, trạng thái phòng (Trống, Đã cọc, Đang thuê, Bảo trì) và bảng giá dịch vụ.",
    icon: Server,
  },
  {
    name: "Nhân viên & Nhật ký thao tác",
    detail: "Phân công nhân viên theo cơ sở và lưu vết bất biến (Audit Log) mọi thay đổi nhạy cảm.",
    icon: ShieldCheck,
  },
  {
    name: "Tài sản & Bàn giao",
    detail: "Danh mục thiết bị từng phòng, giá trị bồi thường và biên bản bàn giao nhận/trả phòng.",
    icon: Wrench,
  },
  {
    name: "Khách thuê & Hợp đồng",
    detail: "Hồ sơ CCCD, tạm trú, đặt cọc giữ phòng, hợp đồng thuê, gia hạn và quyết toán thanh lý.",
    icon: Users,
  },
  {
    name: "Điện-Nước & Hóa đơn VietQR",
    detail: "Chốt chỉ số kèm ảnh đồng hồ, phát hành hóa đơn tự động và sinh mã VietQR Napas247.",
    icon: FileSpreadsheet,
  },
  {
    name: "Thu-Chi & Doanh thu",
    detail: "Sổ quỹ thu-chi theo cơ sở, theo dõi công nợ quá hạn, tỷ lệ lấp đầy và biểu đồ doanh thu.",
    icon: Database,
  },
] as const;

export function SystemHealthPage() {
  const { status, data, serverMessage, latencyMs, errorMessage, lastCheckedAt, refetch } =
    useHealthCheck();
  const { activeRole } = useAppStore();

  const isLoading = status === "loading";

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Kiểm tra kết nối hệ thống
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Xác minh kết nối thời gian thực giữa ứng dụng React 18 và máy chủ FastAPI tại{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              {API_BASE_URL}/health
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline">Chế độ xem: {activeRole}</Badge>
          <Button onClick={() => void refetch()} disabled={isLoading}>
            <RefreshCw
              className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>{isLoading ? "Đang kiểm tra..." : "Kiểm tra lại kết nối"}</span>
          </Button>
        </div>
      </section>

      <section aria-live="polite" aria-label="Kết quả kiểm tra kết nối Backend">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div className="space-y-1">
              <CardTitle>Trạng thái API & Cơ sở dữ liệu</CardTitle>
              <CardDescription>
                {lastCheckedAt
                  ? `Cập nhật lần cuối lúc ${formatDateTimeVN(lastCheckedAt)}`
                  : "Đang thực hiện truy vấn kiểm tra kết nối đầu tiên"}
              </CardDescription>
            </div>

            {status === "loading" ? (
              <Badge variant="secondary">Đang kiểm tra</Badge>
            ) : status === "success" && data?.database === "connected" ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kết nối thành công</span>
              </Badge>
            ) : status === "success" ? (
              <Badge variant="warning">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kết nối DB gián đoạn</span>
              </Badge>
            ) : (
              <Badge variant="danger">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mất kết nối Backend</span>
              </Badge>
            )}
          </CardHeader>

          <CardContent className="pt-6">
            {status === "loading" && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((item) => (
                  <div
                    key={item}
                    className="h-20 animate-pulse rounded-md border border-border bg-muted/60 p-4"
                  />
                ))}
              </div>
            )}

            {status === "success" && data && (
              <div className="space-y-4">
                {serverMessage && (
                  <p className="rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-sm text-[#15803d]">
                    {serverMessage}
                  </p>
                )}

                <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">Dịch vụ Backend</dt>
                    <dd className="mt-1 text-base font-semibold text-foreground">{data.service}</dd>
                  </div>

                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">
                      Phiên bản & Môi trường
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                      v{data.version} ({data.environment})
                    </dd>
                  </div>

                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">Cơ sở dữ liệu</dt>
                    <dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
                      <span>{data.database === "connected" ? "Đã kết nối" : "Ngắt kết nối"}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground">
                        {data.database_dialect}
                      </span>
                    </dd>
                  </div>

                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">Độ trễ phản hồi</dt>
                    <dd className="mt-1 font-mono text-base font-semibold text-primary">
                      {latencyMs !== null ? `${latencyMs} ms` : "—"}
                    </dd>
                  </div>

                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">
                      Thời gian máy chủ (UTC)
                    </dt>
                    <dd className="mt-1 font-mono text-sm text-foreground">
                      {formatDateTimeVN(data.timestamp)}
                    </dd>
                  </div>

                  <div className="rounded-md border border-border bg-background p-4">
                    <dt className="text-xs font-medium text-muted-foreground">Tài liệu OpenAPI</dt>
                    <dd className="mt-1 text-sm">
                      <a
                        href={BACKEND_DOCS_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        Mở Swagger UI (/docs)
                      </a>
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {status === "error" && (
              <div className="space-y-4 rounded-md border border-red-200 bg-red-50/70 p-5">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#b91c1c]" aria-hidden="true" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#b91c1c]">
                      Không thể kết nối tới API Backend
                    </h3>
                    <p className="text-sm text-red-900">{errorMessage}</p>
                  </div>
                </div>

                <div className="rounded-md border border-red-200/80 bg-card p-3.5 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">Hướng dẫn kiểm tra nhanh:</p>
                  <p className="mt-1 font-mono">
                    cd backend ; .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
                  </p>
                </div>

                <div>
                  <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Thử kết nối lại</span>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
              <CardTitle>Phân quyền 3 vai trò (RBAC)</CardTitle>
            </div>
            <CardDescription>
              Kiểm soát truy cập theo vai trò và phạm vi cơ sở phụ trách.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {RBAC_ROLES.map((role) => (
              <div
                key={role.code}
                className="rounded-md border border-border bg-background p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{role.title}</span>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary">
                    {role.code}
                  </code>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{role.scope}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Lộ trình Module Nghiệp vụ Cốt lõi</CardTitle>
            <CardDescription>
              Khung kiến trúc đã sẵn sàng để triển khai chi tiết ở các giai đoạn tiếp theo.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {CORE_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.name}
                  className="rounded-md border border-border bg-background p-3.5"
                >
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-foreground">{mod.name}</h3>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {mod.detail}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
