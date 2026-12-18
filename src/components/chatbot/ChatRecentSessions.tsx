import React from "react";
import { PencilLine, X } from "lucide-react";
import type { ChatSession } from "../../hooks/useChatbot";
import { useLanguage } from "../../i18n/LanguageContext";

interface ChatRecentSessionsProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  showRecentMobile: boolean;
  onSetActiveSessionId: (id: string) => void;
  onCreateNewSession: () => void;
  onDeleteSession: (id: string) => void;
}

function formatChatTimestamp(ts: number): string {
  const now = Date.now();
  const diff = now - ts;
  const day = 24 * 60 * 60 * 1000;
  if (diff < day) return "Today";
  if (diff < 2 * day) return "Yesterday";
  const d = new Date(ts);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function ChatRecentSessions({
  sessions,
  activeSessionId,
  showRecentMobile,
  onSetActiveSessionId,
  onCreateNewSession,
  onDeleteSession,
}: ChatRecentSessionsProps) {
  const { t } = useLanguage();

  return (
    <aside
      aria-label={t("Lịch sử trò chuyện", "Recent chats")}
      className={`w-56 border-r border-[var(--color-surface-container-high)] bg-[var(--color-surface)] flex-col overflow-y-auto ${
        showRecentMobile ? "fixed inset-y-0 left-0 z-30 flex shadow-xl" : "hidden xl:flex"
      }`}
    >
      <div className="p-4 border-b border-[var(--color-surface-container-high)] flex justify-between items-center sticky top-0 bg-[var(--color-surface)] z-10">
        <h2 className="text-[17px] font-semibold text-[var(--color-text-primary)] font-display">
          {t("Gần đây", "Recent Chats")}
        </h2>
        <button
          type="button"
          onClick={onCreateNewSession}
          aria-label={t("Tạo cuộc trò chuyện mới", "New chat")}
          title={t("Tạo cuộc trò chuyện mới", "New chat")}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-surface-container-low)] transition-colors"
        >
          <PencilLine size={18} />
        </button>
      </div>
      <div className="p-2 space-y-1 flex-1">
        {sessions.length === 0 ? (
          <p className="text-[12px] text-[var(--color-text-secondary)] px-3 py-4 text-center">
            {t("Chưa có cuộc trò chuyện nào", "No conversations yet")}
          </p>
        ) : (
          sessions.map((s) => {
            const isActive = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                onClick={() => onSetActiveSessionId(s.id)}
                className={`p-3 rounded-[8px] cursor-pointer transition-colors group relative ${
                  isActive
                    ? "bg-[var(--color-surface-container-low)]"
                    : "hover:bg-[var(--color-surface-container-low)]"
                }`}
              >
                <p className="text-[13px] text-[var(--color-text-primary)] truncate font-medium pr-8">
                  {s.title || t("Cuộc trò chuyện mới", "New conversation")}
                </p>
                <p className="text-[12px] text-[var(--color-text-secondary)] truncate mt-0.5">
                  {formatChatTimestamp(s.updatedAt)}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(t("Xóa cuộc trò chuyện này?", "Delete this chat?"))) onDeleteSession(s.id);
                  }}
                  aria-label={t("Xóa cuộc trò chuyện", "Delete chat")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-surface)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  title={t("Xóa cuộc trò chuyện", "Delete chat")}
                >
                  <X size={15} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
