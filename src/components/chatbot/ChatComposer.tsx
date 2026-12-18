import React from "react";
import { Paperclip, Mic, Send } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";

interface ChatComposerProps {
  userInput: string;
  setUserInput: (val: string) => void;
  loading: boolean;
  onSendMessage: () => void;
  onAttachFile: () => void;
  onMicInput: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onAttachedFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function ChatComposer({
  userInput,
  setUserInput,
  loading,
  onSendMessage,
  onAttachFile,
  onMicInput,
  textareaRef,
  fileInputRef,
  onAttachedFileChange,
}: ChatComposerProps) {
  const { t } = useLanguage();

  return (
    <div className="shrink-0 w-full border-t border-[var(--color-surface-container-high)] bg-[var(--color-surface-bright)] pt-3 pb-3 px-4 md:px-6 z-20">
      <div className="max-w-4xl mx-auto">
        <div className="relative bg-[var(--color-surface)] rounded-[16px] border border-[var(--color-outline-variant)] shadow-sm focus-within:border-[var(--color-primary)] focus-within:ring-1 focus-within:ring-[var(--color-primary)] transition-all duration-200">
          <input
            ref={fileInputRef}
            type="file"
            aria-label={t("Đính kèm tệp vào cuộc trò chuyện", "Attach file to chat")}
            onChange={onAttachedFileChange}
            className="hidden"
          />
          <textarea
            ref={textareaRef}
            value={userInput}
            disabled={loading}
            aria-label={t("Nhập câu hỏi cho trợ lý AI", "Ask AI assistant about your materials")}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSendMessage();
              }
            }}
            rows={1}
            className="w-full bg-transparent border-none focus:ring-0 resize-none text-[15px] text-[var(--color-text-primary)] p-4 pr-36 min-h-[56px] max-h-48 rounded-[16px] placeholder:text-[var(--color-text-secondary)] outline-none"
            placeholder={t("Hỏi Gemini về tài liệu của bạn...", "Ask Gemini about your materials...")}
          />
          <div className="absolute bottom-2 right-2 flex items-center gap-1">
            <button
              type="button"
              onClick={onAttachFile}
              aria-label={t("Đính kèm tệp", "Attach file")}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] rounded-full transition-colors group"
              title={t("Đính kèm tệp", "Attach file")}
            >
              <Paperclip size={18} className="group-hover:text-[var(--color-primary)] transition-colors" />
            </button>
            <button
              type="button"
              onClick={onMicInput}
              aria-label={t("Nhập bằng giọng nói", "Voice input")}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] rounded-full transition-colors group"
              title={t("Nhập bằng giọng nói", "Voice input")}
            >
              <Mic size={18} className="group-hover:text-[var(--color-primary)] transition-colors" />
            </button>
            <button
              type="button"
              onClick={onSendMessage}
              disabled={loading || !userInput.trim()}
              aria-label={t("Gửi tin nhắn", "Send message")}
              className="min-w-[38px] min-h-[38px] bg-[var(--color-primary)] text-white rounded-full hover:bg-[var(--color-primary-hover)] transition-colors ml-1 shadow-sm flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
              title={t("Gửi", "Send")}
            >
              <Send size={18} />
            </button>
          </div>
        </div>
        <p className="text-center text-[12px] text-[var(--color-text-secondary)] mt-2">
          {t(
            "AI có thể mắc sai sót. Hãy kiểm chứng các thông tin quan trọng.",
            "AI can make mistakes. Consider verifying important information."
          )}
        </p>
      </div>
    </div>
  );
}
