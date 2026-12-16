import { api } from "@/services/api";
import type { ApiResponse } from "@/types/api";
import type { UploadFileResult } from "@/types/domain";

export type UploadFolder =
  | "general"
  | "avatars"
  | "properties"
  | "rooms"
  | "assets"
  | "meters"
  | "payments"
  | "tickets"
  | "cccd";

export const uploadService = {
  async uploadImage(file: File, folder: UploadFolder = "general"): Promise<UploadFileResult> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);

    const { data } = await api.post<ApiResponse<UploadFileResult>>("/uploads", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    return data.data;
  },
};
