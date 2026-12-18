import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Cloud, FileText, HardDrive, Loader2, Network, Sparkles } from "lucide-react";
import type { MindMapNode, NotebookPage, TabId, UploadedFile } from "../types";
import { mindMapApi } from "../services/mindMapService";
import { notebookApi } from "../services/notebookService";
import { useLanguage } from "../i18n/LanguageContext";
import MindMapViewer from "./MindMapViewer";
import { Button } from "./ui/Button";

interface MindMapWorkspaceProps {
  files: UploadedFile[];
  activeFileId: string | null;
  onSelectActiveFile: (id: string) => void;
  onUpdateFile: (id: string, update: Partial<UploadedFile>) => void;
  onNavigateTab?: (tab: TabId) => void;
}

type Scope = "library" | "notebook";

export default function MindMapWorkspace({
  files,
  activeFileId,
  onSelectActiveFile,
  onUpdateFile,
  onNavigateTab,
}: MindMapWorkspaceProps) {
  const { t } = useLanguage();
  const libraryFiles = useMemo(
    () => files.filter((file) => file.status === "success" && (file.extractedText || file.summary)),
    [files]
  );
  const [scope, setScope] = useState<Scope>("library");
  const [selectedFileId, setSelectedFileId] = useState(activeFileId || "");
  const [pages, setPages] = useState<NotebookPage[]>([]);
  const [selectedPageId, setSelectedPageId] = useState("");
  const [loadingPages, setLoadingPages] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedFile = libraryFiles.find((file) => file.id === selectedFileId) || libraryFiles[0] || null;
  const selectedPage = pages.find((page) => page.id === selectedPageId) || pages[0] || null;
  const selectedMindMap = scope === "library" ? selectedFile?.mindmap : selectedPage?.mindmap;
  const selectedMeta = scope === "library" ? selectedFile?.mindmapMeta : selectedPage?.mindmapMeta;

  useEffect(() => {
    if (activeFileId && libraryFiles.some((file) => file.id === activeFileId)) {
      setSelectedFileId(activeFileId);
    } else if (!selectedFileId && libraryFiles[0]) {
      setSelectedFileId(libraryFiles[0].id);
    }
  }, [activeFileId, libraryFiles, selectedFileId]);

  const refreshPages = useCallback(async () => {
    try {
      const nextPages = await notebookApi.listPages();
      setPages(nextPages);
      setSelectedPageId((current) => current || nextPages[0]?.id || "");
    } catch (e: any) {
      setError(e?.message || "Không tải được danh sách notebook.");
    } finally {
      setLoadingPages(false);
    }
  }, []);

  useEffect(() => {
    refreshPages();
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [refreshPages]);

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      if (scope === "library") {
        if (!selectedFile) throw new Error("Hãy chọn một file đã phân tích trong Library.");
        const content = selectedFile.extractedText?.trim() || selectedFile.summary?.trim() || "";
        if (!content) throw new Error("File chưa có văn bản đã trích xuất.");
        const result = await mindMapApi.generateFromLibrary({
          id: selectedFile.id,
          name: selectedFile.name,
          content,
        });
        onUpdateFile(selectedFile.id, {
          mindmap: result.mindmap,
          mindmapMeta: {
            provider: result.provider,
            model: result.model,
            sourceHash: result.sourceHash,
            generatedAt: new Date().toISOString(),
          },
        });
      } else {
        if (!selectedPage) throw new Error("Hãy chọn một notebook có nguồn tài liệu.");
        const result = await mindMapApi.generateFromNotebook(selectedPage.id);
        setPages((current) => current.map((page) => page.id === selectedPage.id
          ? {
              ...page,
              mindmap: result.mindmap,
              mindmapMeta: {
                provider: result.provider,
                model: result.model,
                sourceHash: result.sourceHash,
                generatedAt: new Date().toISOString(),
              },
            }
          : page));
      }
    } catch (e: any) {
      setError(e?.message || "Không tạo được sơ đồ tư duy.");
    } finally {
      setGenerating(false);
    }
  };

  const handleMindMapUpdate = (mindmap: MindMapNode) => {
    if (scope === "library" && selectedFile) {
      onUpdateFile(selectedFile.id, { mindmap });
      return;
    }
    if (!selectedPage) return;
    setPages((current) => current.map((page) => page.id === selectedPage.id ? { ...page, mindmap } : page));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      notebookApi.updatePage(selectedPage.id, { mindmap }).catch((e: any) => {
        setError(e?.message || "Không lưu được thay đổi sơ đồ.");
      });
    }, 600);
  };

  const hasSelection = scope === "library" ? !!selectedFile : !!selectedPage;
  const sourceCount = scope === "library" ? (selectedFile ? 1 : 0) : selectedPage?.sourceIds.length || 0;

  return (
    <div className="space-y-4">
      <div className="border border-[var(--color-border-subtle)] bg-[var(--color-surface)] rounded-[10px] p-3 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center p-1 bg-[var(--color-surface-container-low)] rounded-[8px] shrink-0">
          <button
            type="button"
            onClick={() => setScope("library")}
            className={`min-h-[36px] px-3 rounded-[6px] text-[13px] font-medium flex items-center gap-1.5 ${scope === "library" ? "bg-[var(--color-surface)] text-[var(--color-primary)] shadow-sm" : "text-[var(--color-text-secondary)]"}`}
          >
            <FileText size={14} aria-hidden="true" /> {t("Thư viện", "Library")}
          </button>
          <button
            type="button"
            onClick={() => setScope("notebook")}
            className={`min-h-[36px] px-3 rounded-[6px] text-[13px] font-medium flex items-center gap-1.5 ${scope === "notebook" ? "bg-[var(--color-surface)] text-[var(--color-primary)] shadow-sm" : "text-[var(--color-text-secondary)]"}`}
          >
            <BookOpen size={14} aria-hidden="true" /> NotebookLM
          </button>
        </div>

        <div className="min-w-0 flex-1">
          {scope === "library" ? (
            <select
              value={selectedFile?.id || ""}
              aria-label={t("Chọn tệp nguồn từ Thư viện", "Select source file from Library")}
              onChange={(event) => {
                setSelectedFileId(event.target.value);
                onSelectActiveFile(event.target.value);
              }}
              className="w-full h-10 py-0 px-3 rounded-[8px] border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[13px] leading-normal text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary)]"
            >
              {libraryFiles.length === 0 && (
                <option value="">{t("Chưa có file đã phân tích", "No analyzed files yet")}</option>
              )}
              {libraryFiles.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}
            </select>
          ) : (
            <select
              value={selectedPage?.id || ""}
              disabled={loadingPages}
              aria-label={t("Chọn notebook nguồn", "Select source notebook")}
              onChange={(event) => setSelectedPageId(event.target.value)}
              className="w-full h-10 py-0 px-3 rounded-[8px] border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[13px] leading-normal text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary)] disabled:opacity-60"
            >
              {pages.length === 0 && (
                <option value="">{t("Chưa có notebook", "No notebooks yet")}</option>
              )}
              {pages.map((page) => (
                <option key={page.id} value={page.id}>
                  {page.title} ({t(`${page.sourceIds.length} nguồn`, `${page.sourceIds.length} sources`)})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {selectedMeta && (
            <span className="text-[12px] text-[var(--color-text-secondary)] flex items-center gap-1.5">
              {selectedMeta.provider === "local" ? <HardDrive size={13} /> : <Cloud size={13} />}
              {selectedMeta.provider === "local" ? "Local" : "Cloud"} · {selectedMeta.model}
            </span>
          )}
          <span className="text-[12px] text-[var(--color-text-secondary)] whitespace-nowrap">
            {t(`${sourceCount} nguồn`, `${sourceCount} sources`)}
          </span>
          <Button
            size="sm"
            onClick={handleGenerate}
            disabled={!hasSelection || generating}
            className="min-h-[38px] disabled:!bg-slate-200 disabled:!text-slate-700 disabled:!opacity-100"
            icon={generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          >
            {selectedMindMap ? t("Tạo lại", "Regenerate") : t("Tạo sơ đồ", "Generate Mind Map")}
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[6px] border border-[var(--color-error)]/30 bg-[var(--color-error)]/5 px-3 py-2 text-[13px] text-[var(--color-error)]">
          {error}
        </div>
      )}

      {!hasSelection ? (
        <div className="min-h-[420px] border border-dashed border-[var(--color-border-subtle)] rounded-[12px] flex flex-col items-center justify-center text-center px-6 py-10">
          <Network size={36} aria-hidden="true" className="text-[var(--color-text-secondary)] opacity-50 mb-3" />
          <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
            {t("Chưa có nguồn để tạo sơ đồ", "No sources available for mind map")}
          </h2>
          <p className="text-[14px] text-[var(--color-text-secondary)] mt-1.5 max-w-md">
            {t(
              "Phân tích một file trong Thư viện hoặc đính kèm nguồn vào NotebookLM trước để AI tự động dựng sơ đồ tư duy.",
              "Analyze a file in Library or attach sources in NotebookLM first so AI can build your mind map."
            )}
          </p>
          {onNavigateTab && (
            <div className="flex flex-wrap justify-center gap-2.5 mt-5">
              <Button size="sm" onClick={() => onNavigateTab("upload")} icon={<FileText size={14} />}>
                {t("Đi tới Thư viện", "Go to Library")}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigateTab("notebook")} icon={<BookOpen size={14} />}>
                {t("Mở NotebookLM", "Open NotebookLM")}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="relative">
          {generating && (
            <div className="absolute inset-0 z-20 bg-[var(--color-surface)]/80 backdrop-blur-[1px] flex items-center justify-center rounded-[8px]">
              <div className="flex items-center gap-2 text-[14px] text-[var(--color-text-secondary)]">
                <Loader2 size={18} className="animate-spin" />
                Đang phân tích và hợp nhất các phần tài liệu...
              </div>
            </div>
          )}
          <MindMapViewer initialData={selectedMindMap} onUpdate={handleMindMapUpdate} />
        </div>
      )}
    </div>
  );
}
