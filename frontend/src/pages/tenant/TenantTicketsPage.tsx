import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  FileText,
  HelpCircle,
  ImagePlus,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldAlert,
  Star,
  Trash2,
  Wrench,
} from "lucide-react";

import {
  Modal,
  PageSkeleton,
  StatusBadge,
  useToast,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { extractApiErrorMessage, resolveMediaUrl } from "@/services/api";
import { tenantPortalService } from "@/services/tenantPortalService";
import { uploadService } from "@/services/uploadService";
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummaryItem,
} from "@/types/domain";
import { cn } from "@/utils/cn";
import { formatDateTimeVN } from "@/utils/formatters";

const CATEGORY_OPTIONS: {
  value: TicketCategory;
  label: string;
  desc: string;
  icon: typeof Wrench;
}[] = [
  {
    value: "MAINTENANCE",
    label: "Sửa chữa / Báo hỏng",
    desc: "Điện, nước, điều hòa, khóa cửa, nội thất",
    icon: Wrench,
  },
  {
    value: "BILLING",
    label: "Hóa đơn & Tiền phòng",
    desc: "Thắc mắc chỉ số điện nước, phí dịch vụ",
    icon: CreditCard,
  },
  {
    value: "SECURITY",
    label: "An ninh / Tiếng ồn",
    desc: "Mất trật tự, camera, cổng ra vào",
    icon: ShieldAlert,
  },
  {
    value: "CONTRACT",
    label: "Hợp đồng / Gia hạn",
    desc: "Gia hạn, thêm người ở ghép, trả phòng",
    icon: FileText,
  },
  {
    value: "OTHER",
    label: "Yêu cầu khác",
    desc: "Góp ý và các hỗ trợ chung khác",
    icon: HelpCircle,
  },
];

const PRIORITY_OPTIONS: { value: TicketPriority; label: string }[] = [
  { value: "LOW", label: "Thấp" },
  { value: "MEDIUM", label: "Trung bình" },
  { value: "HIGH", label: "Cao" },
  { value: "URGENT", label: "Khẩn cấp" },
];

const STATUS_FILTERS: { value: TicketStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "OPEN", label: "Đã gửi" },
  { value: "IN_PROGRESS", label: "Đang xử lý" },
  { value: "RESOLVED", label: "Hoàn thành" },
  { value: "CLOSED", label: "Đã đóng" },
];

function getCategoryLabel(category: TicketCategory): string {
  return CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? category;
}

function getStepIndex(status: TicketStatus): number {
  if (status === "OPEN") return 1;
  if (status === "IN_PROGRESS") return 2;
  return 3;
}

export function TenantTicketsPage() {
  const toast = useToast();

  const [tickets, setTickets] = useState<TicketSummaryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "ALL">("ALL");

  // Create Ticket Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState<TicketCategory>("MAINTENANCE");
  const [priority, setPriority] = useState<TicketPriority>("MEDIUM");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline rating drafts keyed by ticketId
  const [ratingDrafts, setRatingDrafts] = useState<Record<number, number>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<number, string>>({});
  const [ratingLoadingId, setRatingLoadingId] = useState<number | null>(null);

  // Lightbox image
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await tenantPortalService.listMyTickets({ page: 1, page_size: 50 });
      setTickets(res.items);
    } catch (err: unknown) {
      toast.error("Không thể tải danh sách yêu cầu", extractApiErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    if (statusFilter === "ALL") return tickets;
    return tickets.filter((t) => t.status === statusFilter);
  }, [tickets, statusFilter]);

  const resetForm = () => {
    setCategory("MAINTENANCE");
    setPriority("MEDIUM");
    setTitle("");
    setDescription("");
    setImages([]);
  };

  const handleUploadTicketImages = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const remainingSlots = 3 - images.length;
    if (remainingSlots <= 0) {
      toast.warning("Đã đạt giới hạn ảnh", "Mỗi yêu cầu chỉ đính kèm tối đa 3 ảnh.");
      event.target.value = "";
      return;
    }

    const selectedFiles = files.slice(0, remainingSlots);
    setIsUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedFiles) {
        const res = await uploadService.uploadImage(file, "tickets");
        uploadedUrls.push(res.url);
      }
      setImages((prev) => [...prev, ...uploadedUrls]);
      toast.success(`Đã tải lên ${uploadedUrls.length} ảnh minh chứng`);
    } catch (err: unknown) {
      toast.error("Tải ảnh thất bại", extractApiErrorMessage(err));
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleCreateTicket = async (event: React.FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 3) {
      toast.warning("Tiêu đề quá ngắn", "Vui lòng nhập tiêu đề ít nhất 3 ký tự.");
      return;
    }
    if (description.trim().length < 5) {
      toast.warning("Mô tả quá ngắn", "Vui lòng mô tả chi tiết sự cố (ít nhất 5 ký tự).");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await tenantPortalService.createTicket({
        category,
        priority,
        title: title.trim(),
        description: description.trim(),
        images_json: images,
      });
      setTickets((prev) => [created, ...prev]);
      toast.success("Gửi yêu cầu thành công", `Mã ticket ${created.ticket_code} đã được chuyển tới quản lý.`);
      resetForm();
      setCreateOpen(false);
    } catch (err: unknown) {
      toast.error("Không thể gửi yêu cầu", extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitRating = async (ticketId: number) => {
    const rating = ratingDrafts[ticketId] ?? 5;
    const comment = (feedbackDrafts[ticketId] ?? "").trim();

    setRatingLoadingId(ticketId);
    try {
      const updated = await tenantPortalService.rateTicket(ticketId, {
        rating,
        comment: comment || null,
      });
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success("Cảm ơn bạn đã đánh giá", "Đánh giá của bạn giúp đội ngũ vận hành phục vụ tốt hơn.");
    } catch (err: unknown) {
      toast.error("Gửi đánh giá thất bại", extractApiErrorMessage(err));
    } finally {
      setRatingLoadingId(null);
    }
  };

  if (isLoading && tickets.length === 0) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Báo hỏng & Yêu cầu hỗ trợ
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gửi sự cố phòng trọ kèm hình ảnh, theo dõi tiến độ xử lý và đánh giá chất lượng phục vụ.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadTickets()}
            disabled={isLoading}
          >
            <RefreshCw
              className={isLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </Button>
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Gửi yêu cầu mới</span>
          </Button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((item) => {
          const active = statusFilter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setStatusFilter(item.value)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-border bg-card text-slate-600 hover:bg-slate-50",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tickets List */}
      {filteredTickets.length === 0 ? (
        <Card className="shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <MessageSquarePlus className="h-9 w-9 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">
              Chưa có yêu cầu hỗ trợ nào
            </p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Nếu thiết bị trong phòng gặp sự cố hoặc cần hỗ trợ hợp đồng, hãy nhấn &ldquo;Gửi yêu cầu mới&rdquo;.
            </p>
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="mt-4 bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tạo yêu cầu ngay</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map((ticket) => {
            const step = getStepIndex(ticket.status);
            const selectedStars = ratingDrafts[ticket.id] ?? 5;
            const feedbackValue = feedbackDrafts[ticket.id] ?? "";
            const canRate = ticket.status === "RESOLVED" && ticket.tenant_rating === null;

            return (
              <Card key={ticket.id} className="shadow-xs">
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {ticket.ticket_code}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                          {getCategoryLabel(ticket.category)}
                        </span>
                        <StatusBadge status={ticket.priority} />
                        <StatusBadge status={ticket.status} />
                      </div>
                      <h2 className="pt-1 text-base font-bold text-foreground">{ticket.title}</h2>
                    </div>

                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDateTimeVN(ticket.created_at)}
                    </span>
                  </div>

                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                    {ticket.description}
                  </p>

                  {/* Visual 3-step Progress Bar */}
                  <div className="rounded-xl border border-border bg-slate-50/70 p-3.5">
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      {[
                        { num: 1, label: "Đã gửi" },
                        { num: 2, label: "Đang xử lý" },
                        { num: 3, label: ticket.status === "CLOSED" ? "Đã đóng" : "Hoàn thành" },
                      ].map((s) => {
                        const completed = step >= s.num;
                        const active = step === s.num;
                        return (
                          <div key={s.num} className="flex flex-col items-center gap-1.5">
                            <div
                              className={cn(
                                "flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold transition-colors",
                                completed
                                  ? "border-indigo-600 bg-indigo-600 text-white"
                                  : "border-slate-300 bg-white text-slate-400",
                                active && "ring-4 ring-indigo-100",
                              )}
                            >
                              {completed && step > s.num ? (
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                s.num
                              )}
                            </div>
                            <span
                              className={cn(
                                "font-medium",
                                completed ? "text-slate-900" : "text-slate-400",
                              )}
                            >
                              {s.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {(ticket.assignee_name || ticket.resolution_note) && (
                      <div className="mt-3 space-y-1 border-t border-border pt-2.5 text-xs">
                        {ticket.assignee_name ? (
                          <p className="text-muted-foreground">
                            Nhân viên phụ trách:{" "}
                            <strong className="text-foreground">{ticket.assignee_name}</strong>
                          </p>
                        ) : null}
                        {ticket.resolution_note ? (
                          <p className="text-slate-700">
                            <span className="font-semibold text-emerald-700">Kết quả xử lý: </span>
                            {ticket.resolution_note}
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Attached Images */}
                  {ticket.images_json.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {ticket.images_json.map((imgUrl, idx) => {
                        const fullUrl = resolveMediaUrl(imgUrl);
                        return (
                          <button
                            key={`${ticket.id}-img-${idx}`}
                            type="button"
                            onClick={() => setPreviewImageUrl(fullUrl)}
                            className="overflow-hidden rounded-lg border border-border transition-opacity hover:opacity-90"
                          >
                            <img
                              src={fullUrl}
                              alt={`Ảnh đính kèm ${idx + 1}`}
                              className="h-20 w-24 object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Rating & Feedback */}
                  {canRate ? (
                    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                      <p className="text-sm font-semibold text-emerald-950">
                        Sự cố đã được xử lý! Hãy đánh giá chất lượng phục vụ (1–5 sao):
                      </p>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((starValue) => (
                          <button
                            key={starValue}
                            type="button"
                            onClick={() =>
                              setRatingDrafts((prev) => ({ ...prev, [ticket.id]: starValue }))
                            }
                            aria-label={`Đánh giá ${starValue} sao`}
                            className="rounded p-1 transition-transform hover:scale-110"
                          >
                            <Star
                              className={cn(
                                "h-6 w-6",
                                starValue <= selectedStars
                                  ? "fill-amber-400 text-amber-500"
                                  : "text-slate-300",
                              )}
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                        <span className="ml-2 text-xs font-semibold text-slate-700">
                          {selectedStars}/5 sao
                        </span>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={feedbackValue}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value,
                            }))
                          }
                          placeholder="Nhận xét thêm về thái độ & tốc độ xử lý (tùy chọn)"
                          className="flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm text-foreground focus:border-indigo-500 focus:outline-none"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleSubmitRating(ticket.id)}
                          disabled={ratingLoadingId === ticket.id}
                          className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          {ratingLoadingId === ticket.id ? "Đang gửi..." : "Gửi đánh giá"}
                        </Button>
                      </div>
                    </div>
                  ) : ticket.tenant_rating !== null ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-slate-50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700">Đánh giá của bạn:</span>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={cn(
                                "h-4 w-4",
                                star <= (ticket.tenant_rating ?? 0)
                                  ? "fill-amber-400 text-amber-500"
                                  : "text-slate-300",
                              )}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                      </div>
                      {ticket.tenant_feedback ? (
                        <span className="italic text-muted-foreground">
                          &ldquo;{ticket.tenant_feedback}&rdquo;
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        size="lg"
        title="Gửi yêu cầu hỗ trợ / Báo hỏng"
        description="Chọn loại sự cố, mô tả chi tiết và đính kèm tối đa 3 ảnh hiện trường."
      >
        <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-5">
          {/* Category Visual Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Loại sự cố / Yêu cầu
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = category === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCategory(opt.value)}
                    className={cn(
                      "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
                      active
                        ? "border-indigo-600 bg-indigo-50/70"
                        : "border-border bg-card hover:bg-slate-50",
                    )}
                  >
                    <Icon
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        active ? "text-indigo-600" : "text-slate-400",
                      )}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-foreground">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Mức độ ưu tiên
            </label>
            <div className="grid grid-cols-4 gap-2">
              {PRIORITY_OPTIONS.map((opt) => {
                const active = priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPriority(opt.value)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                      active
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-border bg-card text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title & Description */}
          <div>
            <label htmlFor="ticket-title" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Tiêu đề sự cố <span className="text-rose-600">*</span>
            </label>
            <input
              id="ticket-title"
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Điều hòa phòng P101 bị chảy nước"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ticket-desc" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Mô tả chi tiết <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="ticket-desc"
              required
              minLength={5}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả cụ thể tình trạng, thời điểm xảy ra và khung giờ bạn có mặt tại phòng để kỹ thuật viên qua hỗ trợ..."
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Up to 3 Image Attachments */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Hình ảnh minh chứng ({images.length}/3 ảnh)
              </label>
            </div>

            {images.length < 3 ? (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-400 hover:bg-indigo-50/40">
                <ImagePlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <span>{isUploading ? "Đang tải ảnh lên..." : "Chọn ảnh đính kèm (tối đa 3 ảnh)"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => void handleUploadTicketImages(e)}
                  disabled={isUploading}
                  className="sr-only"
                />
              </label>
            ) : null}

            {images.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {images.map((url, index) => (
                  <div
                    key={`${url}-${index}`}
                    className="relative overflow-hidden rounded-lg border border-border"
                  >
                    <img
                      src={resolveMediaUrl(url)}
                      alt={`Ảnh đã chọn ${index + 1}`}
                      className="h-20 w-24 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                      aria-label="Xóa ảnh"
                      className="absolute top-1 right-1 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {isSubmitting ? "Đang gửi..." : "Gửi yêu cầu hỗ trợ"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lightbox Image Modal */}
      <Modal
        open={previewImageUrl !== null}
        onClose={() => setPreviewImageUrl(null)}
        size="lg"
        title="Ảnh đính kèm yêu cầu hỗ trợ"
      >
        {previewImageUrl ? (
          <img
            src={previewImageUrl}
            alt="Xem chi tiết ảnh đính kèm"
            className="mx-auto max-h-[70vh] rounded-lg object-contain"
          />
        ) : null}
      </Modal>
    </div>
  );
}
