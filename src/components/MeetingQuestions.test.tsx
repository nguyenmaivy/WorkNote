import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { beforeEach, expect, it, vi } from "vitest";
import MeetingQuestions from "./MeetingQuestions";
import { meetingApi } from "../services/meetingApi";
import type { MeetingAnswer } from "../../shared/meeting";
vi.mock("../services/meetingApi", () => ({ meetingApi: { ask: vi.fn() } }));
const answer: MeetingAnswer = { answer: "Đổi sang thứ hai", insufficient_evidence: false, watermark_seq: 12, retrieval_limited: true, sources: [{ id: "s1", revision: 1, source: "mic", start_ms: 1000, end_ms: 4000, text_raw: "Không phải thứ sáu, đổi sang thứ hai" }] };
beforeEach(() => vi.resetAllMocks());
it("asks explicitly and displays answer, watermark and raw source", async () => {
  vi.mocked(meetingApi.ask).mockResolvedValue(answer);
  render(<MeetingQuestions sessionId="one" />);
  expect(screen.getByRole("button", { name: "Hỏi transcript" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Câu hỏi về phiên họp"), "Hạn khi nào?");
  await userEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
  expect(await screen.findByText("Đổi sang thứ hai")).toBeInTheDocument();
  expect(meetingApi.ask).toHaveBeenCalledWith("one", "Hạn khi nào?", expect.any(AbortSignal));
  expect(screen.getByText(/Watermark final seq 12/)).toBeInTheDocument();
  await userEvent.click(screen.getByText("Nguồn [1000–4000 ms]"));
  expect(screen.getByText("Không phải thứ sáu, đổi sang thứ hai")).toBeVisible();
});
it("shows insufficient evidence and reports generation failure without fabricating an answer", async () => {
  vi.mocked(meetingApi.ask).mockResolvedValueOnce({ ...answer, answer: "Chưa đủ nguồn về ngân sách", insufficient_evidence: true, sources: [] }).mockRejectedValueOnce(new Error("Incomplete local LLM output"));
  render(<MeetingQuestions sessionId="one" />);
  await userEvent.type(screen.getByLabelText("Câu hỏi về phiên họp"), "Ngân sách?");
  await userEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
  expect(await screen.findByText("Chưa đủ bằng chứng")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Incomplete local LLM output");
  expect(screen.queryByText("Chưa đủ nguồn về ngân sách")).not.toBeInTheDocument();
});
it("ignores late answers after switching sessions", async () => {
  let resolve!: (value: MeetingAnswer) => void;
  vi.mocked(meetingApi.ask).mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const view = render(<MeetingQuestions sessionId="one" />);
  await userEvent.type(screen.getByLabelText("Câu hỏi về phiên họp"), "Hạn?");
  await userEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
  view.rerender(<MeetingQuestions sessionId="two" />);
  await act(async () => resolve(answer));
  await waitFor(() => expect(screen.queryByText("Đổi sang thứ hai")).not.toBeInTheDocument());
  expect(screen.getByLabelText("Câu hỏi về phiên họp")).toHaveValue("");
});
it("retries automatically on 409 busy note contention and aborts retry on session switch", async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(meetingApi.ask)
      .mockRejectedValueOnce(new Error("409: Local meeting LLM is busy; retry after it finishes"))
      .mockResolvedValueOnce(answer);
    const view = render(<MeetingQuestions sessionId="one" />);
    fireEvent.change(screen.getByLabelText("Câu hỏi về phiên họp"), { target: { value: "Hạn khi nào?" } });
    fireEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
    await act(async () => {});
    expect(screen.getByText("Đang chờ tác vụ tóm tắt hoàn tất...")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(screen.getByText("Đổi sang thứ hai")).toBeInTheDocument();
    expect(meetingApi.ask).toHaveBeenCalledTimes(2);

    let capturedSignal!: AbortSignal;
    vi.mocked(meetingApi.ask).mockImplementationOnce(async (_id, _q, signal) => {
      capturedSignal = signal!;
      throw new Error("409: Local meeting LLM is busy");
    });
    fireEvent.click(screen.getByRole("button", { name: "Hỏi transcript" }));
    await act(async () => {});
    expect(screen.getByText("Đang chờ tác vụ tóm tắt hoàn tất...")).toBeInTheDocument();
    view.rerender(<MeetingQuestions sessionId="two" />);
    expect(capturedSignal.aborted).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(meetingApi.ask).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
