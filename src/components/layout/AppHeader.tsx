import React, { useEffect, useRef, useState } from "react";
import { Menu, Search, CloudLightning, Bell, CircleUserRound, X, Globe, CheckCircle2 } from "lucide-react";
import type { UserProfile } from "../UserProfileSettings";
import { useLanguage } from "../../i18n/LanguageContext";

interface AppHeaderProps {
  hasApiKey: boolean;
  userProfile: UserProfile;
  onOpenSidebar: () => void;
  onOpenSettings: () => void;
  onLogoClick?: () => void;
}

export function AppHeader({
  hasApiKey,
  userProfile,
  onOpenSidebar,
  onOpenSettings,
  onLogoClick,
}: AppHeaderProps) {
  const { lang, setLang, t } = useLanguage();
  const [openPopover, setOpenPopover] = useState<"status" | "notifications" | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPopover(null);
        setMobileSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header className="bg-[var(--color-surface)]/90 backdrop-blur-md fixed top-0 left-0 right-0 z-50 shadow-sm border-b border-[var(--color-border-subtle)]">
      <div className="flex justify-between items-center px-3 sm:px-6 mx-auto h-16 gap-2 relative">
        {mobileSearchOpen && (
          <div className="md:hidden absolute inset-0 px-3 bg-[var(--color-surface)] z-20 flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] pointer-events-none"
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t("Tìm kiếm tài liệu và công cụ", "Search documents and tools")}
                placeholder={t("Tìm kiếm tài liệu...", "Search materials...")}
                type="search"
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 bg-[var(--color-surface-container-low)] rounded-full text-[14px] outline-none focus:ring-2 focus:ring-[var(--color-primary)]/40"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label={t("Đóng ô tìm kiếm", "Close search")}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] shrink-0"
            >
              <X size={20} />
            </button>
          </div>
        )}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)] shrink-0"
            aria-label={t("Mở menu điều hướng", "Open navigation menu")}
          >
            <Menu size={22} />
          </button>
          <button
            type="button"
            onClick={onLogoClick}
            aria-label={t("Về trang Thư viện", "Go to Document Library")}
            className="text-[17px] sm:text-[22px] md:text-[26px] font-bold text-[var(--color-primary)] tracking-[-0.02em] font-display leading-none whitespace-nowrap hover:opacity-85 transition-opacity text-left"
          >
            VietLearn AI Lab
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0" ref={popoverRef}>
          {/* Desktop search */}
          <div className="relative hidden md:block">
            <Search
              size={18}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] pointer-events-none"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("Tìm kiếm tài liệu và công cụ", "Search documents and tools")}
              className="pl-10 pr-4 py-2 bg-[var(--color-surface-container-low)] rounded-full border border-transparent focus:border-[var(--color-primary)] text-[14px] focus:ring-2 focus:ring-[var(--color-primary)]/30 w-56 xl:w-64 outline-none placeholder:text-[var(--color-text-secondary)]"
              placeholder={t("Tìm kiếm...", "Search...")}
              type="search"
            />
          </div>

          {/* Mobile search toggle */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={t("Mở ô tìm kiếm", "Toggle search")}
            aria-expanded={mobileSearchOpen}
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors"
          >
            <Search size={20} />
          </button>

          {/* Language switcher VI | EN */}
          <div
            role="group"
            aria-label={t("Chuyển đổi ngôn ngữ giao diện", "Switch interface language")}
            className="inline-flex items-center rounded-full bg-[var(--color-surface-container-low)] p-0.5 border border-[var(--color-border-subtle)]"
          >
            <button
              type="button"
              onClick={() => setLang("vi")}
              aria-pressed={lang === "vi"}
              aria-label="Tiếng Việt"
              className={`min-h-[34px] px-2.5 rounded-full text-[12px] font-semibold transition-colors flex items-center gap-1 ${
                lang === "vi"
                  ? "bg-[var(--color-primary)] text-white shadow-xs"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              <Globe size={12} aria-hidden="true" className="hidden sm:inline" />
              VI
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              aria-pressed={lang === "en"}
              aria-label="English"
              className={`min-h-[34px] px-2.5 rounded-full text-[12px] font-semibold transition-colors ${
                lang === "en"
                  ? "bg-[var(--color-primary)] text-white shadow-xs"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              EN
            </button>
          </div>

          {/* AI Connection Status Popover */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setOpenPopover((cur) => (cur === "status" ? null : "status"))}
              aria-label={
                hasApiKey
                  ? t("Trạng thái AI: Gemini đang hoạt động", "AI status: Gemini active")
                  : t("Trạng thái AI: Chế độ cục bộ / Demo", "AI status: Local / Demo mode")
              }
              aria-expanded={openPopover === "status"}
              title={
                hasApiKey
                  ? t("Gemini đang hoạt động", "Gemini Active")
                  : t("Chế độ Local / Demo — chưa cấu hình API key", "Local / Demo — API key not configured")
              }
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[var(--color-surface-container-low)] transition-colors ${
                hasApiKey ? "text-[var(--color-secondary)]" : "text-[var(--color-text-secondary)]"
              }`}
            >
              <CloudLightning size={20} />
            </button>

            {openPopover === "status" && (
              <div
                role="dialog"
                aria-label={t("Trạng thái kết nối AI", "AI connection status")}
                className="absolute right-0 mt-2 w-72 rounded-[12px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] shadow-lg p-4 z-50"
              >
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--color-text-primary)]">
                  <CheckCircle2
                    size={16}
                    className={hasApiKey ? "text-[var(--color-secondary)]" : "text-[var(--color-warning)]"}
                  />
                  <span>
                    {hasApiKey
                      ? t("Gemini Cloud đã sẵn sàng", "Gemini Cloud Ready")
                      : t("Chế độ Local / Demo", "Local / Demo Mode")}
                  </span>
                </div>
                <p className="text-[13px] text-[var(--color-text-secondary)] mt-1.5 leading-relaxed">
                  {hasApiKey
                    ? t(
                        "Kết nối AI đang hoạt động. Bạn có thể phân tích tài liệu, chat, tạo sơ đồ tư duy và câu hỏi ôn tập.",
                        "AI connection is active. You can analyze files, chat, generate mind maps, and build quizzes."
                      )
                    : t(
                        "Chưa cấu hình GEMINI_API_KEY. Hệ thống sẽ dùng mô hình cục bộ hoặc chế độ minh họa.",
                        "GEMINI_API_KEY is not configured. The app will use local models or demo mode."
                      )}
                </p>
              </div>
            )}
          </div>

          {/* Notifications Popover */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setOpenPopover((cur) => (cur === "notifications" ? null : "notifications"))}
              aria-label={t("Thông báo", "Notifications")}
              aria-expanded={openPopover === "notifications"}
              title={t("Thông báo", "Notifications")}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors"
            >
              <Bell size={20} />
            </button>

            {openPopover === "notifications" && (
              <div
                role="dialog"
                aria-label={t("Danh sách thông báo", "Notifications list")}
                className="absolute right-0 mt-2 w-72 rounded-[12px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] shadow-lg p-4 z-50"
              >
                <p className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                  {t("Thông báo", "Notifications")}
                </p>
                <p className="text-[13px] text-[var(--color-text-secondary)] mt-2">
                  {t("Hiện chưa có thông báo mới nào.", "You have no new notifications.")}
                </p>
              </div>
            )}
          </div>

          {/* User Profile */}
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              onOpenSettings();
            }}
            aria-label={userProfile.displayName || t("Thông tin cá nhân", "User profile settings")}
            title={userProfile.displayName || t("Thông tin cá nhân", "User profile settings")}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[var(--color-surface-container-low)] transition-colors overflow-hidden"
          >
            {userProfile.avatarBase64 ? (
              <img src={userProfile.avatarBase64} alt={t("Ảnh đại diện", "Avatar")} className="w-8 h-8 rounded-full object-cover" />
            ) : (
              <CircleUserRound size={24} className="text-[var(--color-text-secondary)] hover:text-[var(--color-primary)]" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
