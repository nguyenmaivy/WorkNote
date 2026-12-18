import React, { useRef, useEffect, useState } from "react";
import type { UploadedFile } from "../types";
import { Bot, History, PanelRight } from "lucide-react";
import { useChatbot } from "../hooks/useChatbot";
import { useLanguage } from "../i18n/LanguageContext";
import { ChatRecentSessions } from "./chatbot/ChatRecentSessions";
import { ChatContextPicker } from "./chatbot/ChatContextPicker";
import { ChatComposer } from "./chatbot/ChatComposer";
import { ChatMessageList } from "./chatbot/ChatMessageList";

interface ChatbotSectionProps {
  files: UploadedFile[];
  activeFile: UploadedFile | null;
  onSelectActiveFile: (id: string) => void;
}

export default function ChatbotSection({
  files,
  activeFile,
  onSelectActiveFile,
}: ChatbotSectionProps) {
  const {
    sessions,
    activeSessionId,
    setActiveSessionId,
    activeSession,
    contextFiles,
    userInput,
    setUserInput,
    loading,
    copiedId,
    feedbackMap,
    createNewSession,
    deleteSession,
    addToContext,
    removeFromContext,
    handleSendMessage,
    handleCopy,
    setFeedback,
    handleMic,
  } = useChatbot(files, activeFile, onSelectActiveFile);

  const { t } = useLanguage();
  const [showRecentMobile, setShowRecentMobile] = useState(false);
  const [showContextMobile, setShowContextMobile] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, loading]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = `${Math.min(ta.scrollHeight, 192)}px`;
    }
  }, [userInput]);

  const handleAttachedFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleSendMessage(`📎 (Attached: ${file.name}). For full analysis, please upload via the Library tab first.`);
    e.target.value = "";
  };

  const messages = activeSession?.messages ?? [];

  return (
    <div className="flex min-h-[580px] h-[calc(100vh-16rem)] rounded-[12px] border border-[var(--color-border-subtle)] overflow-hidden bg-[var(--color-surface-bright)] shadow-xs">
      {/* LEFT PANEL */}
      <ChatRecentSessions
        sessions={sessions}
        activeSessionId={activeSessionId}
        showRecentMobile={showRecentMobile}
        onSetActiveSessionId={(id) => {
          setActiveSessionId(id);
          setShowRecentMobile(false);
        }}
        onCreateNewSession={() => {
          createNewSession();
          setShowRecentMobile(false);
        }}
        onDeleteSession={deleteSession}
      />

      {/* CENTER PANEL */}
      <section className="flex-1 flex flex-col relative h-full min-w-0">
        <div className="h-16 border-b border-[var(--color-surface-container-high)] flex items-center justify-between px-4 md:px-6 bg-[var(--color-surface)] z-10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[var(--color-primary-fixed)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <Bot size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-[var(--color-text-primary)] truncate font-display">
                {t("Trợ Lý Học Tập AI", "Gemini AI Assistant")}
              </h2>
              <p className="text-[12px] text-[var(--color-secondary)] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--color-secondary)]" />
                {t("Trực tuyến", "Online")}
              </p>
            </div>
          </div>
          <div className="flex gap-1 items-center">
            <button
              type="button"
              onClick={() => setShowRecentMobile(true)}
              aria-label={t("Lịch sử trò chuyện", "Recent chats")}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] rounded-full transition-colors xl:hidden"
              title={t("Lịch sử trò chuyện", "Recent chats")}
            >
              <History size={20} />
            </button>
            <button
              type="button"
              onClick={() => setShowContextMobile(true)}
              aria-label={t("Ngữ cảnh tài liệu và giọng đọc", "Active context and voice settings")}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] rounded-full transition-colors lg:hidden"
              title={t("Ngữ cảnh tài liệu", "Active context")}
            >
              <PanelRight size={20} />
            </button>
          </div>
        </div>

        <ChatMessageList
          messages={messages}
          contextFiles={contextFiles}
          loading={loading}
          copiedId={copiedId}
          feedbackMap={feedbackMap}
          messagesEndRef={messagesEndRef}
          onSendMessage={handleSendMessage}
          onCopy={handleCopy}
          onFeedback={setFeedback}
        />

        <ChatComposer
          userInput={userInput}
          setUserInput={setUserInput}
          loading={loading}
          onSendMessage={() => handleSendMessage()}
          onAttachFile={() => fileInputRef.current?.click()}
          onMicInput={handleMic}
          textareaRef={textareaRef}
          fileInputRef={fileInputRef}
          onAttachedFileChange={handleAttachedFile}
        />
      </section>

      {/* RIGHT PANEL */}
      <ChatContextPicker
        showContextMobile={showContextMobile}
        setShowContextMobile={setShowContextMobile}
        contextFiles={contextFiles}
        files={files}
        onRemoveFromContext={removeFromContext}
        onAddToContext={addToContext}
      />
    </div>
  );
}
