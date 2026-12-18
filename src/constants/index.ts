import {
  FileText,
  MessageSquare,
  Network,
  Gamepad2,
  Mic,
  Notebook,
} from "lucide-react";
import type { TabId, AccentRegion } from "../types";
import type { LucideIcon } from "lucide-react";

// ─── Tab Navigation ───────────────────────────────────────────────────────────

export interface TabConfig {
  id: TabId;
  /** Short label shown in the sidebar (EN) */
  label: string;
  /** Short label shown in the sidebar (VI) */
  labelVi: string;
  /** Full hero heading shown above the page content (EN) */
  pageTitle: string;
  /** Full hero heading shown above the page content (VI) */
  pageTitleVi: string;
  icon: LucideIcon;
  /** Subtitle shown under the hero heading (EN) */
  desc: string;
  /** Subtitle shown under the hero heading (VI) */
  descVi: string;
  /** If true, App.tsx skips the page header + paddings; component fills viewport */
  fullBleed?: boolean;
}

export const TABS: TabConfig[] = [
  {
    id: "upload",
    label: "Library",
    labelVi: "Thư viện",
    pageTitle: "Document Library",
    pageTitleVi: "Thư Viện Tài Liệu",
    icon: FileText,
    desc: "Upload, organize, and extract text from your study materials.",
    descVi: "Tải lên, sắp xếp và trích xuất nội dung từ tài liệu học tập của bạn.",
  },
  {
    id: "chat",
    label: "AI Chatbot",
    labelVi: "Trợ lý AI",
    pageTitle: "Gemini AI Assistant",
    pageTitleVi: "Trợ Lý Học Tập AI",
    icon: MessageSquare,
    desc: "Chat with AI grounded in your active document — ask questions, summarize, translate, on demand.",
    descVi: "Trò chuyện cùng AI bám sát tài liệu đang mở — hỏi đáp, tóm tắt và dịch thuật tức thì.",
    fullBleed: true,
  },
  {
    id: "notebook",
    label: "NotebookLM",
    labelVi: "NotebookLM",
    pageTitle: "NotebookLM Workspace",
    pageTitleVi: "Không Gian NotebookLM",
    icon: Notebook,
    desc: "Create source-grounded study notebooks: upload sources, attach them to notebooks, and chat directly over your materials.",
    descVi: "Tạo không gian học tập theo nguồn tài liệu: tải nguồn lên, đính kèm vào notebook và hỏi đáp trực tiếp trên nội dung đó.",
  },
  {
    id: "mindmap",
    label: "Mind Maps",
    labelVi: "Sơ đồ tư duy",
    pageTitle: "AI-Powered Mind Map Editor",
    pageTitleVi: "Trình Tạo Sơ Đồ Tư Duy AI",
    icon: Network,
    desc: "Visualize your knowledge as a hierarchical tree — expand, collapse, and edit branches directly.",
    descVi: "Trực quan hóa kiến thức thành cây phân cấp — mở rộng, thu gọn và chỉnh sửa nhánh trực tiếp.",
  },
  {
    id: "game",
    label: "RPG Games",
    labelVi: "Game RPG",
    pageTitle: "Academic RPG Lobby",
    pageTitleVi: "Sảnh Game Ôn Tập RPG",
    icon: Gamepad2,
    desc: "Review knowledge through an integrated 2D RPG game with quizzes generated from your materials.",
    descVi: "Ôn tập kiến thức qua trò chơi 2D RPG tích hợp câu hỏi trắc nghiệm từ tài liệu của bạn.",
  },
  {
    id: "meeting",
    label: "Meeting",
    labelVi: "Họp & Ghi âm",
    pageTitle: "Meeting & Conversation",
    pageTitleVi: "Họp & Hội Thoại",
    icon: Mic,
    desc: "Local meeting recording, online live translation, and text/TTS tools — choose your data processing mode clearly.",
    descVi: "Ghi họp local, hội thoại dịch online và công cụ văn bản/TTS — chọn rõ chế độ xử lý dữ liệu.",
  },
];

// ─── Supported Languages ──────────────────────────────────────────────────────

export interface LanguageOption {
  code: string;
  label: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "vi", label: "Vietnamese" },
  { code: "en", label: "English" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "es", label: "Spanish" },
  { code: "ru", label: "Russian" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "th", label: "Thai" },
  { code: "id", label: "Indonesian" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
];

/**
 * Map code → display name.
 */
export const LANGUAGE_NAME_MAP: Record<string, string> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((l) => [l.code, l.label])
);

// ─── Accent / Dialect Options ─────────────────────────────────────────────────

export interface AccentOption {
  value: AccentRegion;
  label: string;
  labelVi: string;
  emoji: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { value: "north", label: "Northern (Hanoi)", labelVi: "Miền Bắc (Hà Nội)", emoji: "" },
  { value: "central", label: "Central (Huế)", labelVi: "Miền Trung (Huế)", emoji: "" },
  { value: "south", label: "Southern (Saigon)", labelVi: "Miền Nam (Sài Gòn)", emoji: "" },
];

// ─── Quick Chat Chips ─────────────────────────────────────────────────────────

export interface QuickChip {
  iconKey: "summary" | "translate" | "quiz";
  label: string;
  labelVi: string;
  prompt: string;
  promptVi: string;
}

export const QUICK_CHAT_CHIPS: QuickChip[] = [
  {
    iconKey: "summary",
    label: "Quick summary",
    labelVi: "Tóm tắt nhanh",
    prompt: "Give me a concise bullet-point summary of this lesson.",
    promptVi: "Hãy tóm tắt bài học này thành các gạch đầu dòng ngắn gọn, dễ nhớ.",
  },
  {
    iconKey: "translate",
    label: "Translate to Vietnamese",
    labelVi: "Dịch sang tiếng Việt",
    prompt:
      "Translate this lesson into Vietnamese, preserving all bullet points, list structure, and headings exactly.",
    promptVi:
      "Hãy dịch bài học này sang tiếng Việt, giữ nguyên cấu trúc tiêu đề và các gạch đầu dòng.",
  },
  {
    iconKey: "quiz",
    label: "Generate quiz",
    labelVi: "Tạo câu hỏi ôn tập",
    prompt:
      "Generate 3 multiple-choice review questions with the correct answer and a brief explanation for each, based on this lesson.",
    promptVi:
      "Tạo 3 câu hỏi trắc nghiệm ôn tập kèm đáp án đúng và giải thích ngắn gọn dựa trên tài liệu này.",
  },
];

// ─── Supported File Types ───────────────────────────────────────────────────────

export const SUPPORTED_FILE_TYPES = {
  extensions: [
    ".pdf", ".txt", ".md", ".csv", ".docx", ".xlsx",
    ".png", ".jpg", ".jpeg", ".webp",
    ".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac",
    ".mp4", ".webm",
  ],
  accept:
    "application/pdf, text/plain, text/markdown, text/csv, application/vnd.openxmlformats-officedocument.wordprocessingml.document, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, image/png, image/jpeg, image/webp, audio/mpeg, audio/mp3, audio/wav, audio/x-wav, audio/mp4, audio/x-m4a, audio/aac, audio/ogg, audio/flac, video/mp4, video/webm, .pdf, .txt, .md, .csv, .docx, .xlsx, .png, .jpg, .jpeg, .webp, .mp3, .wav, .m4a, .ogg, .flac, .aac, .mp4, .webm",
};

