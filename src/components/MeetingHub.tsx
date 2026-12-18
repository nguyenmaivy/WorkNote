import { useCallback, useEffect, useState } from "react";
import MeetingWorkspace from "./MeetingWorkspace";
import AudioSpeechLab from "./AudioSpeechLab";
import { meetingApi } from "../services/meetingApi";
import { useLanguage } from "../i18n/LanguageContext";

export default function MeetingHub() {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"local" | "live" | "text">("local");
  const [localActive, setLocalActive] = useState<boolean | null>(null);
  const [onlineActive, setOnlineActive] = useState(false);

  const checkAudio = useCallback(async () => {
    try {
      const sessions = await meetingApi.sessions();
      const active = sessions.some((s) => ["starting", "recording", "stopping"].includes(s.status));
      setLocalActive(active);
      return !active;
    } catch {
      setLocalActive(null);
      return false;
    }
  }, []);

  useEffect(() => {
    void checkAudio();
    const timer = setInterval(() => void checkAudio(), 2000);
    return () => clearInterval(timer);
  }, [checkAudio]);

  const modes: Array<{ id: "local" | "live" | "text"; label: string }> = [
    { id: "local", label: t("Ghi họp local", "Local Meeting") },
    { id: "live", label: t("Hội thoại online", "Live Translation") },
    { id: "text", label: t("Văn bản & TTS", "Text & TTS") },
  ];

  return (
    <div className="h-full w-full">
      <nav aria-label={t("Chế độ Meeting", "Meeting modes")} className="mb-4 flex flex-wrap gap-2">
        {modes.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={mode === item.id}
            disabled={onlineActive && mode !== item.id}
            onClick={() => setMode(item.id)}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              mode === item.id
                ? "bg-indigo-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
      {localActive !== false && (
        <p role="status" className="mb-4 text-sm text-amber-800 bg-amber-50 p-3 rounded-lg border border-amber-200">
          {localActive
            ? t(
                "Có phiên local đang ghi. Dừng phiên trước khi bật mic online hoặc TTS.",
                "A local recording session is active. Stop it before enabling online mic or TTS."
              )
            : t(
                "Chưa xác minh trạng thái phiên local. Mic online và TTS tạm khóa.",
                "Local session status could not be verified. Online mic and TTS are temporarily locked."
              )}
        </p>
      )}
      {onlineActive && (
        <p role="status" className="mb-4 text-sm text-red-700 bg-red-50 p-3 rounded-lg border border-red-200">
          {t("Dừng mic online trước khi đổi chế độ.", "Stop the online microphone before switching modes.")}
        </p>
      )}
      {mode === "local" ? (
        <MeetingWorkspace />
      ) : (
        <AudioSpeechLab
          key={mode}
          mode={mode}
          audioBlocked={localActive !== false}
          checkAudio={checkAudio}
          onActiveChange={setOnlineActive}
        />
      )}
    </div>
  );
}
