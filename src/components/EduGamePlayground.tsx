import React, { useState } from "react";
import type { QuizQuestion } from "../types";
import { Gamepad2, Star, Timer, Puzzle, Tractor } from "lucide-react";
import GameFarmLobby from "./GameFarmLobby";
import { ClassicQuiz } from "./game/classic/ClassicQuiz";
import { useLanguage } from "../i18n/LanguageContext";

interface EduGamePlaygroundProps {
  quizList?: QuizQuestion[];
}

export default function EduGamePlayground({ quizList }: EduGamePlaygroundProps) {
  const { t } = useLanguage();
  const [activeSubTab, setActiveSubTab] = useState<"farm_lobby" | "classic_quiz">("farm_lobby");

  // Fallback default quizzes if user hasn't processed any files yet
  const defaultQuizzes: QuizQuestion[] = [
    {
      id: "fallback_q1",
      question: "Để chuyển một ứng dụng Web (SaaS) sang di động mà không cần viết lại mã nguồn gốc hoàn toàn, kỹ thuật bao bọc nào sau đây được sử dụng?",
      options: [
        "Sử dụng Capacitor / Cordova chạy Webview bọc Native Bridge",
        "Biên dịch trực tiếp mã HTML sang mã máy Swift",
        "Sử dụng trình giả lập Android Studio chạy trên máy khách",
        "Nhúng mã Web tĩnh thông qua file tin nhắn SMS"
      ],
      correctAnswer: "Sử dụng Capacitor / Cordova chạy Webview bọc Native Bridge",
      explanation: "Capacitor giúp bọc toàn bộ code HTML/JS/CSS của bạn chạy trong WebView của di động, đồng thời cấp quyền truy cập phần cứng thông qua mã JS Bridge."
    },
    {
      id: "fallback_q2",
      question: "Vì sao khi chạy thử ứng dụng di động dạng local bằng Expo Go, ta thường sử dụng tuỳ chọn '--tunnel'?",
      options: [
        "Để tăng dung lượng tải của ảnh và video",
        "Để điện thoại khác lớp mạng (hoặc dùng 3G/4G) vẫn kết nối trực tiếp đến máy tính chạy bundler thông qua ngrok",
        "Để tự động dịch ngôn ngữ tài liệu",
        "Để lưu trữ dữ liệu offline trực tiếp vào RAM"
      ],
      correctAnswer: "Để điện thoại khác lớp mạng (hoặc dùng 3G/4G) vẫn kết nối trực tiếp đến máy tính chạy bundler thông qua ngrok",
      explanation: "Tùy chọn --tunnel thiết lập một đường hầm truyền dữ liệu an toàn ngrok, kết nối trực tiếp smartphone và máy chủ Metro bọc ngoài giới hạn mạng cục bộ (LAN)."
    },
    {
      id: "fallback_q3",
      question: "Phương pháp bảo mật cốt lõi để phòng tránh mã độc nhúng trong tệp PDF/Docs khi trích xuất chữ viết là gì?",
      options: [
        "Đổi tên đuôi tệp thành .jpg bằng ứng dụng văn phòng",
        "Mở tệp và phân tách chữ viết trong môi trường Container Sandbox cách ly, hoặc kết xuất ảnh vật lý rồi quét OCR điểm ảnh",
        "Yêu cầu người gửi tự ký cam kết không có mã độc ẩn",
        "Chỉ mở tệp trên máy tính dùng Windows XP để tránh lây lan"
      ],
      correctAnswer: "Mở tệp và phân tách chữ viết trong môi trường Container Sandbox cách ly, hoặc kết xuất ảnh vật lý rồi quét OCR điểm ảnh",
      explanation: "Môi trường Sandbox cách ly các khối mã thực thi tiềm ẩn từ PDF khỏi máy chủ chính. Chuyển PDF sang ảnh để quét OCR giúp triệt tiêu hoàn toàn mã độc."
    }
  ];

  const activeQuizzes = quizList && quizList.length > 0 ? quizList : defaultQuizzes;

  // Classic Quiz States
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const [quizScore, setQuizScore] = useState<number>(0);
  const [quizFinished, setQuizFinished] = useState<boolean>(false);

  const handleQuizAnswerSelect = (option: string) => {
    setSelectedAnswers((prev) => ({
      ...prev,
      [currentQuestionIndex]: option
    }));
    setShowExplanation(true);
  };

  const nextQuizQuestion = () => {
    setShowExplanation(false);
    if (currentQuestionIndex < activeQuizzes.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
    } else {
      let correctCount = 0;
      activeQuizzes.forEach((q, idx) => {
        if (selectedAnswers[idx] === q.correctAnswer) {
          correctCount++;
        }
      });
      setQuizScore(correctCount);
      setQuizFinished(true);
    }
  };

  const restartClassicQuiz = () => {
    setCurrentQuestionIndex(0);
    setSelectedAnswers({});
    setShowExplanation(false);
    setQuizFinished(false);
  };

  return (
    <div className="flex flex-col gap-6" id="edu-gameboard">
      {/* Hero Banner */}
      <section className="relative rounded-[16px] overflow-hidden bg-[var(--color-primary)]/5 p-6 md:p-7 border border-[var(--color-primary)]/15">
        <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-[var(--color-primary)]/20 to-transparent rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-[var(--color-primary)] text-white p-2 rounded-lg shadow-md">
              <Gamepad2 size={24} />
            </div>
            <h2 className="text-[22px] md:text-[26px] font-bold text-[var(--color-text-primary)] font-display tracking-tight">
              {t("Chơi & Ôn Tập", "Play & Learn")}
            </h2>
          </div>
          <p className="text-[14px] md:text-[15px] text-[var(--color-text-secondary)] max-w-2xl leading-relaxed mt-2">
            {t(
              "Biến tài liệu học tập thành trò chơi tương tác. Thử thách bản thân, tích lũy điểm XP và ghi nhớ kiến thức qua lặp lại ngắt quãng.",
              "Transform your study materials into interactive games. Challenge yourself, earn XP, and master the concepts through active recall and spaced repetition."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 sm:gap-3 mt-6">
          <button
            type="button"
            onClick={() => setActiveSubTab("farm_lobby")}
            className={`flex items-center gap-2 min-h-[42px] px-4 sm:px-5 py-2 rounded-full text-[14px] font-semibold transition-all whitespace-nowrap ${
              activeSubTab === "farm_lobby"
                ? "bg-[var(--color-primary)] text-white shadow-md shadow-[var(--color-primary)]/20"
                : "bg-[var(--color-surface)] border border-[var(--color-outline-variant)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Tractor size={18} aria-hidden="true" />
            {t("Nông trại", "Farm Game")}
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("classic_quiz")}
            className={`flex items-center gap-2 min-h-[42px] px-4 sm:px-5 py-2 rounded-full text-[14px] font-semibold transition-all whitespace-nowrap ${
              activeSubTab === "classic_quiz"
                ? "bg-[var(--color-primary)] text-white shadow-md shadow-[var(--color-primary)]/20"
                : "bg-[var(--color-surface)] border border-[var(--color-outline-variant)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            <Puzzle size={18} aria-hidden="true" />
            {t("Trắc nghiệm", "Classic Quiz")}
          </button>
        </div>
      </section>

      {/* Main Game Area */}
      <section>
        {activeSubTab === "farm_lobby" && (
          <div className="animate-fade-in space-y-6">
            <div className="bg-amber-50 border border-amber-200 rounded-[12px] p-4 flex items-start gap-3">
              <Star className="text-amber-500 shrink-0 mt-0.5" size={20} aria-hidden="true" />
              <div>
                <h3 className="text-[14px] font-bold text-amber-900 mb-1">
                  {t("Mô phỏng Nông trại Tương tác", "Interactive Farm Simulator")}
                </h3>
                <p className="text-[13px] text-amber-800 leading-relaxed">
                  {t(
                    "Gieo hạt bằng cách trả lời đúng câu hỏi. Tưới cây qua các phiên ôn tập hằng ngày và thu hoạch điểm kiến thức khi trưởng thành.",
                    "Plant seeds by answering questions correctly. Water them with daily reviews. Harvest knowledge points when they fully grow!"
                  )}
                </p>
              </div>
            </div>
            
            <GameFarmLobby />
          </div>
        )}

        {activeSubTab === "classic_quiz" && (
          <div className="animate-fade-in">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-[20px] font-bold text-[var(--color-text-primary)] font-display flex items-center gap-2">
                <Timer className="text-[var(--color-primary)]" size={24} />
                Focus Mode
              </h3>
              <div className="text-[13px] text-[var(--color-text-secondary)] font-medium bg-[var(--color-surface-container-low)] px-3 py-1.5 rounded-full">
                {activeQuizzes.length} Questions
              </div>
            </div>

            <ClassicQuiz 
              activeQuizzes={activeQuizzes}
              currentQuestionIndex={currentQuestionIndex}
              selectedAnswers={selectedAnswers}
              showExplanation={showExplanation}
              quizScore={quizScore}
              quizFinished={quizFinished}
              onAnswerSelect={handleQuizAnswerSelect}
              onNextQuestion={nextQuizQuestion}
              onRestartQuiz={restartClassicQuiz}
            />
          </div>
        )}
      </section>
    </div>
  );
}
