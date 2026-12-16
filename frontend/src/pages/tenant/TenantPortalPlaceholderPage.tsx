import { FileText, QrCode, Wrench } from "lucide-react";
import { Link } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const TENANT_CAPABILITIES = [
  {
    title: "Hợp đồng & Biên bản bàn giao",
    description:
      "Xem thông tin phòng đang thuê, thời hạn hợp đồng, tiền đặt cọc và danh mục tài sản đã bàn giao khi nhận phòng.",
    icon: FileText,
  },
  {
    title: "Hóa đơn tháng & Mã VietQR",
    description:
      "Theo dõi chỉ số điện-nước kèm ảnh đồng hồ hàng tháng, quét mã VietQR theo đúng số tiền cần thanh toán và gửi minh chứng.",
    icon: QrCode,
  },
  {
    title: "Ticket hỗ trợ & Báo hỏng",
    description:
      "Gửi yêu cầu sửa chữa điện, nước, thiết bị kèm hình ảnh hiện trường và theo dõi tiến độ xử lý của nhân viên phụ trách.",
    icon: Wrench,
  },
] as const;

export function TenantPortalPlaceholderPage() {
  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Cổng Khách thuê</h1>
            <Badge variant="outline">TENANT</Badge>
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Phân hệ tự phục vụ dành riêng cho khách thuê phòng, tách biệt hoàn toàn với không gian
            quản trị của Chủ trọ và Nhân viên.
          </p>
        </div>

        <Button variant="outline" asChild>
          <Link to="/">Quay lại kiểm tra hệ thống</Link>
        </Button>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {TENANT_CAPABILITIES.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title}>
              <CardHeader>
                <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-md bg-accent text-accent-foreground">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <CardTitle>{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Badge variant="secondary">Sẵn sàng tích hợp API</Badge>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
