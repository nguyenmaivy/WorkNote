import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MeetingWorkspace from "./MeetingWorkspace";
import { meetingApi } from "../services/meetingApi";

vi.mock("./MindMapViewer", () => ({ default: (props: any) => <div data-testid="mindmap-viewer" data-compact={String(Boolean(props?.compact))}>MindMap Canvas</div> }));
vi.mock("../services/meetingApi", () => ({ meetingApi: {
  note: vi.fn(), generateNote: vi.fn(), sessions: vi.fn(), devices: vi.fn(), start: vi.fn(), importWeb: vi.fn(), importAudio: vi.fn(), session: vi.fn(), events: vi.fn(), socket: vi.fn(), stop: vi.fn(), remove: vi.fn(), exportUrl: vi.fn(),
} }));

const session = { id: "m-1", source: "mic" as const, status: "running", title: "Team sync" };
function socketMock() {
  const handlers: Record<string, (event: any) => void> = {};
  return { send: vi.fn(), close: vi.fn(), set onmessage(fn: (event: any) => void) { handlers.message = fn; }, get onmessage() { return handlers.message; }, emit(value: unknown) { handlers.message?.({ data: JSON.stringify(value) }); } };
}

describe("MeetingWorkspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(meetingApi.note).mockResolvedValue({ note: null, status: "idle", error: null });
    vi.mocked(meetingApi.sessions).mockResolvedValue([]);
    vi.mocked(meetingApi.devices).mockResolvedValue([{ id: "mic-1", label: "Desk mic" }]);
    vi.mocked(meetingApi.session).mockResolvedValue(session);
    vi.mocked(meetingApi.events).mockResolvedValue({ events: [], next_seq: 0 });
    vi.mocked(meetingApi.socket).mockResolvedValue(socketMock() as any);
  });

  it("requires consent, starts only through the API, then renders final transcript events", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);
    const start = screen.getByRole("button", { name: /bắt đầu ghi/i });
    expect(start).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(start);
    await waitFor(() => expect(meetingApi.start).toHaveBeenCalledWith({ source: "mic", consent: true, final_engine: "sherpa" }));
    expect(await screen.findByRole("heading", { name: "Team sync" })).toBeInTheDocument();
    const ws = await vi.mocked(meetingApi.socket).mock.results[0].value;
    ws.emit({ type: "event", event: { seq: 1, type: "transcript.final", payload: { segment: { text_raw: "Hello" } } } });
    expect(await screen.findByText("Hello")).toBeInTheDocument();
  });

  it("offers experimental FunASR and sends its engine without Whisper vocabulary", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    render(<MeetingWorkspace />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Nhận dạng:" }), "funasr");
    expect(screen.queryByRole("textbox", { name: /Tên riêng/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() => expect(meetingApi.start).toHaveBeenCalledWith({ source: "mic", consent: true, final_engine: "funasr" }));
  });

  it("passes optional multilingual engine and vocabulary to the backend", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    render(<MeetingWorkspace />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Nhận dạng:" }), "whisper");
    await user.type(screen.getByRole("textbox", { name: /Tên riêng/ }), "Microsoft, OpenAI");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() => expect(meetingApi.start).toHaveBeenCalledWith({ source: "mic", consent: true, final_engine: "whisper", vocabulary: "Microsoft, OpenAI" }));
  });

  it("hydrates bounded event pages until all durable events are fetched without duplicate seqs", async () => {
    const first = Array.from({ length: 100 }, (_, i) => ({ seq: i + 1, type: "transcript.final", payload: { segment: { text_raw: `line-${i + 1}` } } }));
    vi.mocked(meetingApi.sessions).mockResolvedValue([session]);
    vi.mocked(meetingApi.events)
      .mockResolvedValueOnce({ events: first, next_seq: 100 })
      .mockResolvedValueOnce({ events: [{ seq: 101, type: "transcript.final", payload: { segment: { text_raw: "last-line" } } }], next_seq: 101 });
    const ws = socketMock(); vi.mocked(meetingApi.socket).mockResolvedValue(ws as any);
    render(<MeetingWorkspace />);
    await userEvent.click(await screen.findByRole("button", { name: /Team sync/ }));
    await waitFor(() => expect(screen.getByText("last-line")).toBeInTheDocument());
    expect(meetingApi.events).toHaveBeenNthCalledWith(1, session.id, 0);
    expect(meetingApi.events).toHaveBeenNthCalledWith(2, session.id, 100);
    ws.emit({ type: "event", event: { seq: 101, type: "transcript.final", payload: { segment: { text_raw: "last-line" } } } });
    expect(screen.getAllByText("last-line")).toHaveLength(1);
  });

  it("replays Vietnamese on reconnect and continues live without stopping or duplicating", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    const first = socketMock(), second = socketMock();
    vi.mocked(meetingApi.socket).mockResolvedValueOnce(first as any).mockResolvedValueOnce(second as any);
    const event = { seq: 1, type: "transcript.final", segment: { text_raw: "Cuộc họp tiếng Việt" } };
    render(<MeetingWorkspace />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() => expect(first.send).toHaveBeenCalled());
    first.emit({ type: "event", event });
    expect(await screen.findByText("Cuộc họp tiếng Việt")).toBeInTheDocument();
    vi.mocked(meetingApi.events).mockResolvedValue({ events: [event], next_seq: 1 });
    await user.click(screen.getByRole("button", { name: "Kết nối lại" }));
    await waitFor(() => expect(second.send).toHaveBeenCalled());
    second.emit({ type: "event", event });
    second.emit({ type: "event", event: { seq: 2, type: "transcript.final", segment: { text_raw: "Tiếp tục ghi âm" } } });
    expect(await screen.findByText("Tiếp tục ghi âm")).toBeInTheDocument();
    expect(screen.getAllByText("Cuộc họp tiếng Việt")).toHaveLength(1);
    expect(meetingApi.stop).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Dừng ghi" })).toBeEnabled();
  });

  it("replaces provisional captions, clears on final and ignores stale previews", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    const ws = socketMock();
    vi.mocked(meetingApi.socket).mockResolvedValue(ws as any);
    render(<MeetingWorkspace />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() => expect(ws.send).toHaveBeenCalled());
    ws.emit({ type: "transcript.partial", segment: { start_ms: 0, end_ms: 500, text_raw: "Xin" } });
    expect(await screen.findByText("Xin")).toBeInTheDocument();
    ws.emit({ type: "transcript.partial", segment: { start_ms: 0, end_ms: 1000, text_raw: "Xin chào" } });
    expect(await screen.findByText("Xin chào")).toBeInTheDocument();
    expect(screen.queryByText("Xin")).not.toBeInTheDocument();
    ws.emit({ type: "event", event: { seq: 1, type: "transcript.final", segment: { start_ms: 0, end_ms: 5000, text_raw: "Xin chào cả nhà" } } });
    expect(await screen.findByText("Xin chào cả nhà")).toBeInTheDocument();
    expect(screen.queryByText("Xin chào")).not.toBeInTheDocument();
    ws.emit({ type: "transcript.partial", segment: { start_ms: 0, end_ms: 4000, text_raw: "Bản tạm cũ" } });
    await waitFor(() => expect(screen.queryByText("Bản tạm cũ")).not.toBeInTheDocument());
  });

  it("shows durable gaps and exits recording when the worker fails", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    const ws = socketMock();
    vi.mocked(meetingApi.socket).mockResolvedValue(ws as any);
    render(<MeetingWorkspace />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() => expect(ws.send).toHaveBeenCalled());
    ws.emit({ type: "transcript.partial", segment: { start_ms: 0, end_ms: 1000, text_raw: "Unfinished preview" } });
    expect(await screen.findByText("Unfinished preview")).toBeInTheDocument();
    ws.emit({ type: "event", event: { seq: 1, type: "gap", start_ms: 0, end_ms: 1000, reason: "capture interrupted" } });
    ws.emit({ type: "event", event: { seq: 2, type: "error", message: "Device disconnected" } });
    expect(await screen.findByText("Khoảng trống âm thanh: capture interrupted")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Device disconnected");
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.queryByText("Unfinished preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xuất bản" })).toBeEnabled();
  });

  it("surfaces API failures and does not start before consent", async () => {
    vi.mocked(meetingApi.sessions).mockRejectedValue(new Error("Offline"));
    render(<MeetingWorkspace />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    expect(meetingApi.start).not.toHaveBeenCalled();
  });

  it("switches to web source and imports YouTube transcript", async () => {
    const webSession = { id: "m-web", source: "web" as const, status: "stopped", title: "YouTube [123]" };
    vi.mocked(meetingApi.importWeb).mockResolvedValue(webSession);
    vi.mocked(meetingApi.session).mockResolvedValue(webSession);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Nguồn âm thanh" }), "web");
    const input = screen.getByPlaceholderText(/youtube.com/i);
    expect(input).toBeInTheDocument();
    await user.type(input, "https://www.youtube.com/watch?v=12345678901");
    await user.click(screen.getByRole("button", { name: /Nhập transcript/i }));
    await waitFor(() => expect(meetingApi.importWeb).toHaveBeenCalledWith({ url: "https://www.youtube.com/watch?v=12345678901" }));
  });

  it("generates and displays mindmap from transcript finals", async () => {
    const stoppedSession = { id: "m-stopped", source: "mic" as const, status: "stopped", title: "Done session" };
    vi.mocked(meetingApi.sessions).mockResolvedValue([stoppedSession]);
    vi.mocked(meetingApi.session).mockResolvedValue(stoppedSession);
    vi.mocked(meetingApi.events).mockResolvedValue({
      events: [{ seq: 1, type: "transcript.final", payload: { segment: { text_raw: "Ý tưởng chính của buổi họp" } } }],
      next_seq: 1,
    });
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, mindmap: { id: "root", label: "Gốc", children: [] } }),
    });
    vi.stubGlobal("fetch", fakeFetch);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);
    await user.click(await screen.findByRole("button", { name: /Done session/i }));
    const mindmapBtn = await screen.findByRole("button", { name: "Sơ đồ tư duy" });
    await user.click(mindmapBtn);
    await waitFor(() => expect(fakeFetch).toHaveBeenCalledWith("/api/mindmaps/generate", expect.objectContaining({ method: "POST" })));
    expect(fakeFetch).toHaveBeenCalledWith("/api/mindmaps/generate", expect.objectContaining({ body: expect.stringContaining("Ý tưởng chính của buổi họp") }));
    expect(screen.getByTestId("mindmap-viewer")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("offers direct Mindmap CTA in Copilot tab when stopped with finals and gates during recording", async () => {
    const recordingSession = { id: "m-rec", source: "mic" as const, status: "recording", title: "Live sync" };
    const stoppedSession = { id: "m-done", source: "mic" as const, status: "stopped", title: "Done sync" };
    vi.mocked(meetingApi.sessions).mockResolvedValue([recordingSession, stoppedSession]);
    vi.mocked(meetingApi.session).mockResolvedValueOnce(recordingSession).mockResolvedValueOnce(stoppedSession);
    vi.mocked(meetingApi.events).mockResolvedValue({
      events: [{ seq: 1, type: "transcript.final", payload: { segment: { text_raw: "Chốt kế hoạch phát hành" } } }],
      next_seq: 1,
    });
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, mindmap: { id: "root", label: "Gốc", children: [] } }),
    });
    vi.stubGlobal("fetch", fakeFetch);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);

    await user.click(await screen.findByRole("button", { name: /Live sync/i }));
    await user.click(screen.getByRole("button", { name: "Trợ lý AI" }));
    await user.click(screen.getByRole("tab", { name: "Sơ đồ tư duy" }));
    expect(screen.getByText(/Kết thúc cuộc họp để tạo sơ đồ tư duy/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tạo sơ đồ tư duy" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Done sync/i }));
    const cta = await screen.findByRole("button", { name: "Tạo sơ đồ tư duy" });
    await user.click(cta);
    await waitFor(() => expect(fakeFetch).toHaveBeenCalledWith("/api/mindmaps/generate", expect.objectContaining({ method: "POST" })));
    expect(screen.getByTestId("mindmap-viewer")).toHaveAttribute("data-compact", "true");
    vi.unstubAllGlobals();
  });

  it("sanitizes unsafe characters from exported markdown filenames", async () => {
    const stoppedSession = { id: "m-exp", source: "mic" as const, status: "stopped", title: "Họp 12/05: Kế hoạch*?" };
    vi.mocked(meetingApi.sessions).mockResolvedValue([stoppedSession]);
    vi.mocked(meetingApi.session).mockResolvedValue(stoppedSession);
    vi.mocked(meetingApi.exportUrl).mockResolvedValue(new Blob(["# Meeting"], { type: "text/markdown" }));
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-md");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const downloads: string[] = [];
    const origCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, "createElement").mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === "a") {
        const desc = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, "download");
        Object.defineProperty(el, "download", {
          set(val: string) { downloads.push(val); desc?.set?.call(this, val); },
          get() { return desc?.get?.call(this) ?? ""; },
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    try {
      const user = userEvent.setup();
      render(<MeetingWorkspace />);
      await user.click(await screen.findByRole("button", { name: /Họp 12\/05/i }));
      await user.click(await screen.findByRole("button", { name: "Xuất bản" }));
      await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
      expect(downloads[0]).toMatch(/\.md$/);
      expect(downloads[0]).not.toMatch(/[\\/:*?"<>|]/);
    } finally {
      createElementSpy.mockRestore();
      anchorClick.mockRestore();
      createObjectURL.mockRestore();
      revokeObjectURL.mockRestore();
    }
  });

  it("passes explicit third-language selection to meetingApi.start when Whisper is selected", async () => {
    vi.mocked(meetingApi.start).mockResolvedValue(session);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Nhận dạng:" }), "whisper");
    await user.selectOptions(screen.getByRole("combobox", { name: "Ngôn ngữ" }), "ja");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /bắt đầu ghi/i }));
    await waitFor(() =>
      expect(meetingApi.start).toHaveBeenCalledWith({
        source: "mic",
        consent: true,
        final_engine: "whisper",
        language: "ja",
        vocabulary: "",
      })
    );
  });

  it("uploads recorded meeting audio file without querying devices", async () => {
    const fileSession = { id: "m-file", source: "file" as const, status: "stopped", title: "recorded.wav" };
    vi.mocked(meetingApi.importAudio).mockResolvedValue(fileSession);
    vi.mocked(meetingApi.session).mockResolvedValue(fileSession);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);
    vi.mocked(meetingApi.devices).mockClear();

    await user.selectOptions(screen.getByRole("combobox", { name: "Nguồn âm thanh" }), "file");
    expect(meetingApi.devices).not.toHaveBeenCalledWith("file");

    const uploadBtn = screen.getByRole("button", { name: /Tải file ghi âm/i });
    expect(uploadBtn).toBeDisabled();

    const file = new File(["RIFF"], "recorded.wav", { type: "audio/wav" });
    await user.upload(screen.getByLabelText(/Tệp âm thanh/i), file);
    await user.selectOptions(screen.getByRole("combobox", { name: "Nhận dạng tệp ghi âm" }), "whisper");
    await user.selectOptions(screen.getByRole("combobox", { name: "Ngôn ngữ" }), "ja");
    await user.click(screen.getByRole("checkbox"));
    expect(uploadBtn).toBeEnabled();
    await user.click(uploadBtn);

    await waitFor(() =>
      expect(meetingApi.importAudio).toHaveBeenCalledWith({
        file,
        final_engine: "whisper",
        language: "ja",
        consent: true,
      })
    );
  });

  it("submits YouTube ASR options with engine and language selection", async () => {
    const webSession = { id: "m-web-asr", source: "web" as const, status: "recording", title: "YouTube [eG5RpppF-Xo]" };
    vi.mocked(meetingApi.importWeb).mockResolvedValue(webSession);
    vi.mocked(meetingApi.session).mockResolvedValue(webSession);
    const user = userEvent.setup();
    render(<MeetingWorkspace />);

    await user.selectOptions(screen.getByRole("combobox", { name: "Nguồn âm thanh" }), "web");
    await user.type(screen.getByPlaceholderText(/youtube.com/i), "https://www.youtube.com/live/eG5RpppF-Xo");
    await user.selectOptions(screen.getByRole("combobox", { name: "Chế độ YouTube" }), "asr");
    await user.selectOptions(screen.getByRole("combobox", { name: "Nhận dạng YouTube" }), "funasr");
    await user.selectOptions(screen.getByRole("combobox", { name: "Ngôn ngữ" }), "ja");
    await user.click(screen.getByRole("button", { name: /Nhập transcript/i }));

    await waitFor(() =>
      expect(meetingApi.importWeb).toHaveBeenCalledWith({
        url: "https://www.youtube.com/live/eG5RpppF-Xo",
        mode: "asr",
        final_engine: "funasr",
        language: "ja",
      })
    );
  });
});