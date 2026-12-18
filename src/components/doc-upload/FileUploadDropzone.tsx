import React, { useRef } from "react";
import { Upload, Film, FileText, Link as LinkIcon, ArrowRight, Loader2, AlertTriangle } from "lucide-react";
import { SUPPORTED_FILE_TYPES } from "../../constants";
import { useLanguage } from "../../i18n/LanguageContext";

interface FileUploadDropzoneProps {
  isDragging: boolean;
  setIsDragging: (val: boolean) => void;
  onFileDrop: (e: React.DragEvent) => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  fileUrl: string;
  setFileUrl: (url: string) => void;
  urlError: string | null;
  setUrlError: (err: string | null) => void;
  isFetchingUrl: boolean;
  onImportFromLink: (e: React.FormEvent) => void;
}

export function FileUploadDropzone({
  isDragging,
  setIsDragging,
  onFileDrop,
  onFileSelect,
  fileUrl,
  setFileUrl,
  urlError,
  setUrlError,
  isFetchingUrl,
  onImportFromLink,
}: FileUploadDropzoneProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={onFileDrop}
      onClick={() => fileInputRef.current?.click()}
      className={`relative border-2 border-dashed rounded-[12px] p-6 md:p-10 bg-[var(--color-surface)] flex flex-col items-center justify-center cursor-pointer transition-all duration-300 min-h-[260px] group ${
        isDragging
          ? "border-[var(--color-primary)] bg-[var(--color-primary-fixed)]/30 dropzone-active"
          : "border-[var(--color-outline-variant)] hover:bg-[var(--color-surface-container-low)] hover:border-[var(--color-primary)]"
      }`}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={onFileSelect}
        className="hidden"
        accept={SUPPORTED_FILE_TYPES.accept}
        aria-label={t("Chọn tệp tài liệu để tải lên", "Select study files to upload")}
        multiple
      />

      <div
        className={`w-16 h-16 rounded-full bg-[var(--color-primary)] text-white flex items-center justify-center mb-4 transition-transform shadow-[var(--shadow-primary-glow)] ${
          isDragging ? "scale-110 animate-bounce-soft" : "group-hover:scale-110"
        }`}
      >
        <Upload size={28} aria-hidden="true" />
      </div>

      <h2 className="text-[20px] font-semibold text-[var(--color-text-primary)] mb-1 font-display text-center">
        {isDragging
          ? t("Thả tệp để bắt đầu trích xuất", "Drop files to extract")
          : t("Kéo thả tệp vào đây", "Drag & Drop files here")}
      </h2>
      <p className="text-[14px] md:text-[15px] text-[var(--color-text-secondary)] mb-5 text-center max-w-md">
        {t(
          "Video (MP4) hoặc Tài liệu (PDF, PNG, JPG, TXT). Dung lượng tối đa: 200MB.",
          "Videos (MP4) or Documents (PDF, PNG, JPG, TXT). Max file size: 200MB."
        )}
      </p>

      <button
        id="upload-dropzone-trigger"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          fileInputRef.current?.click();
        }}
        className="bg-[var(--color-surface)] border border-[var(--color-primary)] text-[var(--color-primary)] text-[14px] font-medium min-h-[44px] py-2.5 px-6 rounded-full hover:bg-[var(--color-primary-fixed)]/40 transition-colors"
      >
        {t("Chọn tệp từ máy", "Browse Files")}
      </button>

      {/* Capability chips */}
      <div
        className="flex flex-wrap justify-center gap-4 mt-6 mb-4 border-t border-[var(--color-outline-variant)]/40 pt-6 w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 bg-[var(--color-surface-container-low)] px-4 py-2.5 rounded-[8px] border border-[var(--color-outline-variant)]/50">
          <Film size={20} aria-hidden="true" className="text-[var(--color-primary)] shrink-0" />
          <div className="text-left">
            <div className="text-[13px] font-medium text-[var(--color-text-primary)] leading-tight">
              {t("Tệp MP4", "MP4 Files")}
            </div>
            <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
              {t("Mở trong AI Video Lab", "Opens in AI Video Lab")}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-[var(--color-surface-container-low)] px-4 py-2.5 rounded-[8px] border border-[var(--color-outline-variant)]/50">
          <FileText size={20} aria-hidden="true" className="text-[var(--color-secondary)] shrink-0" />
          <div className="text-left">
            <div className="text-[13px] font-medium text-[var(--color-text-primary)] leading-tight">
              {t("PDF / Ảnh / TXT", "PDF / Images / TXT")}
            </div>
            <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
              {t("Mở trong Phòng phân tích", "Opens in Analysis Lab")}
            </div>
          </div>
        </div>
      </div>

      {/* URL Link input — noValidate so custom bilingual inline error renders cleanly */}
      <form
        noValidate
        onSubmit={onImportFromLink}
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-2 mt-2 w-full max-w-md"
      >
        <span className="text-[12px] text-[var(--color-text-secondary)] font-medium">
          {t("hoặc", "or")}
        </span>
        <div className="relative w-full">
          <LinkIcon
            size={18}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] pointer-events-none"
          />
          <input
            type="url"
            value={fileUrl}
            aria-label={t("Dán đường dẫn YouTube, PDF hoặc MP3", "Paste a YouTube, PDF, or MP3 link")}
            aria-invalid={Boolean(urlError)}
            onChange={(e) => {
              setFileUrl(e.target.value);
              if (urlError) setUrlError(null);
            }}
            placeholder={t(
              "Dán liên kết YouTube / PDF / MP3 vào đây...",
              "Paste a YouTube / PDF / MP3 link here..."
            )}
            className={`w-full pl-10 pr-12 py-2.5 min-h-[44px] bg-[var(--color-surface-container-low)] border rounded-[8px] text-[14px] focus:ring-2 outline-none transition-all placeholder:text-[var(--color-text-secondary)] ${
              urlError
                ? "border-[var(--color-error)] focus:ring-[var(--color-error)]/30 focus:border-[var(--color-error)]"
                : "border-[var(--color-outline-variant)] focus:ring-[var(--color-primary)]/30 focus:border-[var(--color-primary)]"
            }`}
          />
          <button
            type="submit"
            disabled={isFetchingUrl || !fileUrl.trim()}
            aria-label={t("Tải và phân tích liên kết", "Fetch and analyze link")}
            title={t("Tải và phân tích liên kết", "Fetch & analyze link")}
            className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] text-[var(--color-primary)] hover:bg-[var(--color-primary-fixed)]/40 rounded-full transition-colors flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isFetchingUrl ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <ArrowRight size={18} />
            )}
          </button>
        </div>
        {urlError && (
          <p role="alert" className="text-[12px] text-[var(--color-error)] font-medium flex items-center gap-1.5 self-start">
            <AlertTriangle size={14} aria-hidden="true" className="shrink-0" />
            <span>{urlError}</span>
          </p>
        )}
      </form>
    </section>
  );
}
