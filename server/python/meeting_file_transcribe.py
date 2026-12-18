"""Offline audio/video and YouTube transcription helper; JSONL events on stdout, diagnostics on stderr."""
import argparse
from array import array
import contextlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / "models" / "stt" / "sherpa-vi-int8-20250420"
WHISPER_MODEL = MODEL.parent / "whisper-base-ct2"
SUPPORTED_LANGUAGES = ("auto", "vi", "en", "ja", "zh", "ko", "fr", "de", "es")
YOUTUBE_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/)|youtu\.be/)([a-zA-Z0-9_-]{11})"
)
PROTOCOL_OUTPUT = None


def event(kind, **data):
    print(
        json.dumps({"type": kind, **data}, ensure_ascii=False, allow_nan=False),
        file=PROTOCOL_OUTPUT or sys.stdout,
        flush=True,
    )


def extract_youtube_id(url):
    if not isinstance(url, str):
        return None
    match = YOUTUBE_ID_RE.search(url.strip())
    return match.group(1) if match else None


def canonical_youtube_url(url):
    video_id = extract_youtube_id(url)
    if not video_id:
        raise ValueError("Invalid YouTube URL")
    return f"https://www.youtube.com/watch?v={video_id}"


def load_recognizer(args):
    engine = args.engine
    lang = args.language or "auto"
    if lang not in SUPPORTED_LANGUAGES:
        raise ValueError(f"unsupported language: {lang}")

    if engine == "sherpa":
        import numpy as np
        import sherpa_onnx

        for name in (
            "encoder-epoch-12-avg-8.int8.onnx",
            "decoder-epoch-12-avg-8.onnx",
            "joiner-epoch-12-avg-8.int8.onnx",
            "tokens.txt",
        ):
            if not (args.model / name).is_file():
                raise FileNotFoundError(f"missing local model file: {args.model / name}")
        recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=str(args.model / "encoder-epoch-12-avg-8.int8.onnx"),
            decoder=str(args.model / "decoder-epoch-12-avg-8.onnx"),
            joiner=str(args.model / "joiner-epoch-12-avg-8.int8.onnx"),
            tokens=str(args.model / "tokens.txt"),
            num_threads=args.threads,
            sample_rate=16000,
            feature_dim=80,
            decoding_method="modified_beam_search",
            max_active_paths=4,
        )

        def recognize_sherpa(samples):
            waveform = np.asarray(samples, dtype=np.float32) / 32768
            if len(waveform) < 1600:
                waveform = np.pad(waveform, (0, 1600 - len(waveform)))
            stream = recognizer.create_stream()
            stream.accept_waveform(16000, waveform)
            recognizer.decode_stream(stream)
            return stream.result.text.strip(), "vi"

        return recognize_sherpa

    if engine == "funasr":
        if __package__:
            from .meeting_funasr import load_funasr
        else:
            from meeting_funasr import load_funasr
        funasr_recognize = load_funasr(args)

        def recognize_funasr(samples):
            return funasr_recognize(samples).strip(), lang

        return recognize_funasr

    import numpy as np
    from faster_whisper import WhisperModel

    model = WhisperModel(
        str(WHISPER_MODEL),
        device="cpu",
        compute_type="int8",
        cpu_threads=args.threads,
        num_workers=1,
        local_files_only=True,
    )

    def recognize_whisper(samples):
        waveform = np.asarray(samples, dtype=np.float32) / 32768
        if len(waveform) == 0 or float(np.sqrt(np.mean(waveform * waveform))) < 0.001:
            return "", lang
        segments, info = model.transcribe(
            waveform,
            task="transcribe",
            language=None if lang == "auto" else lang,
            beam_size=3,
            condition_on_previous_text=False,
            initial_prompt=args.vocabulary or None,
            vad_filter=False,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
        detected = getattr(info, "language", None) or lang
        return text, detected

    return recognize_whisper


def _ytdlp_cookie_config():
    cookiefile = os.environ.get("WORKNOTE_YTDLP_COOKIEFILE", "").strip()
    if cookiefile:
        return {"cookiefile": cookiefile, "cli_args": ["--cookies", cookiefile]}
    browser_spec = os.environ.get("WORKNOTE_YTDLP_COOKIES_FROM_BROWSER", "").strip()
    if browser_spec:
        parts = tuple(part.strip() for part in browser_spec.split(":", 1) if part.strip())
        if parts:
            return {"cookiesfrombrowser": parts, "cli_args": ["--cookies-from-browser", browser_spec]}
    return {"cli_args": []}


def _ytdlp_py311_executable():
    candidate = ROOT / ".venv-funasr-trial" / "Scripts" / "python.exe"
    return candidate if candidate.is_file() else None


def _run_ytdlp_cli(python_exe, canonical_url, out_template, cookie_cfg, max_seconds=None, prefer_system_ssl=False):
    yt_args = [
        "-f",
        "bestaudio/best",
        "--no-playlist",
        "--extractor-args",
        "youtube:player_client=default,-visionos",
        "--max-filesize",
        "2147483648",
        "--quiet",
        "--no-warnings",
        "-o",
        out_template,
    ]
    if shutil.which("node"):
        yt_args.extend(["--js-runtimes", "node"])
    yt_args.extend(cookie_cfg["cli_args"])
    if max_seconds is not None:
        yt_args.extend(["--download-sections", f"*0-{float(max_seconds):.3f}"])
    yt_args.append(canonical_url)

    if prefer_system_ssl and sys.platform == "win32":
        bootstrap = (
            "import json, sys; "
            "sys.modules['certifi'] = None; "
            "sys.modules['requests'] = None; "
            "import yt_dlp; "
            "sys.exit(yt_dlp.main(json.loads(sys.argv[1])))"
        )
        cmd = [str(python_exe), "-c", bootstrap, json.dumps(yt_args)]
    else:
        cmd = [str(python_exe), "-m", "yt_dlp", *yt_args]

    proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=sys.stderr, stderr=sys.stderr, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"yt_dlp exited with code {proc.returncode}")


def download_youtube_audio(canonical_url, temp_dir, max_seconds=None):
    out_template = str(Path(temp_dir) / "%(id)s.%(ext)s")
    cookie_cfg = _ytdlp_cookie_config()
    py311 = _ytdlp_py311_executable() if sys.version_info < (3, 11) and "yt_dlp" not in sys.modules else None
    if py311 is not None:
        _run_ytdlp_cli(py311, canonical_url, out_template, cookie_cfg, max_seconds=max_seconds, prefer_system_ssl=True)
    else:
        try:
            import yt_dlp
            from yt_dlp.utils import download_range_func

            opts = {
                "format": "bestaudio/best",
                "noplaylist": True,
                "extractor_args": {"youtube": {"player_client": ["default", "-visionos"]}},
                "outtmpl": out_template,
                "quiet": True,
                "no_warnings": True,
                "noprogress": True,
                "max_filesize": 2 * 1024 * 1024 * 1024,
            }
            if shutil.which("node"):
                opts["js_runtimes"] = {"node": {}}
            if "cookiefile" in cookie_cfg:
                opts["cookiefile"] = cookie_cfg["cookiefile"]
            elif "cookiesfrombrowser" in cookie_cfg:
                opts["cookiesfrombrowser"] = cookie_cfg["cookiesfrombrowser"]
            if max_seconds is not None:
                opts["download_ranges"] = download_range_func(None, [(0, float(max_seconds))])
            with contextlib.redirect_stdout(sys.stderr):
                with yt_dlp.YoutubeDL(opts) as ydl:
                    ydl.download([canonical_url])
        except ImportError:
            fallback_python = _ytdlp_py311_executable() or (ROOT / ".venv-meeting-m0" / "Scripts" / "python.exe")
            if not fallback_python.is_file():
                raise RuntimeError("yt_dlp is not installed in this Python environment")
            _run_ytdlp_cli(
                fallback_python,
                canonical_url,
                out_template,
                cookie_cfg,
                max_seconds=max_seconds,
                prefer_system_ssl=True,
            )

    candidates = [
        p
        for p in Path(temp_dir).iterdir()
        if p.is_file() and not p.name.endswith(".part") and p.stat().st_size > 0
    ]
    if not candidates:
        raise RuntimeError("No audio file downloaded from YouTube")
    return max(candidates, key=lambda p: p.stat().st_size)


def decode_audio_chunks(media_path, max_seconds=None, stop_event=None):
    import av

    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    max_samples = int(max_seconds * 16000) if max_seconds is not None else None
    emitted = 0

    def emit_frame(resampled):
        nonlocal emitted
        raw = bytes(resampled.planes[0])[: resampled.samples * 2]
        pcm = array("h")
        pcm.frombytes(raw)
        if sys.byteorder != "little":
            pcm.byteswap()
        if max_samples is not None:
            remaining = max_samples - emitted
            if remaining <= 0:
                return None
            if len(pcm) > remaining:
                pcm = pcm[:remaining]
        if not pcm:
            return None
        start = emitted
        emitted += len(pcm)
        return pcm, start

    with av.open(str(media_path)) as container:
        audio_streams = [s for s in container.streams if s.type == "audio"]
        if not audio_streams:
            raise ValueError("No audio stream found in media file")
        stream = audio_streams[0]
        for packet in container.demux(stream):
            if stop_event and stop_event.is_set():
                return
            for frame in packet.decode():
                if stop_event and stop_event.is_set():
                    return
                for resampled in resampler.resample(frame):
                    out = emit_frame(resampled)
                    if out is not None:
                        yield out
                    if max_samples is not None and emitted >= max_samples:
                        return
        for resampled in resampler.resample(None):
            if stop_event and stop_event.is_set():
                return
            out = emit_frame(resampled)
            if out is not None:
                yield out
            if max_samples is not None and emitted >= max_samples:
                return


def run(args, recognizer_factory=None, segmenter_factory=None, download_fn=None, decode_fn=None):
    stop = threading.Event()

    def handle_signal(_signum, _frame):
        stop.set()

    prev_sigint = signal.getsignal(signal.SIGINT)
    prev_sigterm = signal.getsignal(signal.SIGTERM) if hasattr(signal, "SIGTERM") else None
    try:
        signal.signal(signal.SIGINT, handle_signal)
        if hasattr(signal, "SIGTERM"):
            signal.signal(signal.SIGTERM, handle_signal)
    except ValueError:
        pass

    def commands():
        try:
            for line in sys.stdin:
                if len(line) > 4096:
                    break
                stripped = line.strip()
                if not stripped:
                    continue
                command = json.loads(stripped)
                if isinstance(command, dict) and command.get("type") == "stop":
                    stop.set()
                    return
        except Exception:
            pass

    command_thread = threading.Thread(target=commands, daemon=True)

    try:
        if args.source_type == "youtube":
            target_input = canonical_youtube_url(args.input)
        else:
            media_path = Path(args.input)
            if not media_path.is_file():
                raise FileNotFoundError(f"Audio file not found: {args.input}")
            target_input = media_path

        if args.max_seconds is not None and (not math.isfinite(args.max_seconds) or args.max_seconds <= 0):
            raise ValueError("max-seconds must be a positive finite number")

        recognize = recognizer_factory(args) if recognizer_factory else load_recognizer(args)
        if segmenter_factory:
            segmenter = segmenter_factory(args)
        else:
            if __package__:
                from .meeting_segmentation import SpeechSegmenter
            else:
                from meeting_segmentation import SpeechSegmenter
            segmenter = SpeechSegmenter(max_seconds=5 if args.engine == "funasr" else 10)

        # Load native runtimes before a Windows stdin reader can hold their startup lock.
        command_thread.start()
        event("ready")

        def emit_utterances(utterances):
            for utterance, begin, end in utterances:
                if stop.is_set():
                    break
                result = recognize(utterance)
                if isinstance(result, tuple):
                    text, detected_lang = result
                else:
                    text, detected_lang = result, args.language
                text = (text or "").strip()
                if text:
                    event(
                        "transcript.final",
                        text=text,
                        start_ms=int(begin * 1000 // 16000),
                        end_ms=int(end * 1000 // 16000),
                        language=detected_lang or args.language or "auto",
                    )

        with tempfile.TemporaryDirectory(prefix="worknote-file-asr-") as temp_dir:
            if args.source_type == "youtube":
                dl = download_fn or download_youtube_audio
                audio_path = dl(target_input, temp_dir, args.max_seconds)
            else:
                audio_path = target_input

            decoder = decode_fn or decode_audio_chunks
            for pcm, start_sample in decoder(audio_path, args.max_seconds, stop):
                if stop.is_set():
                    break
                emit_utterances(segmenter.feed(pcm, start_sample))

            if not stop.is_set():
                emit_utterances(segmenter.flush())

        event("done")
        return 0
    except Exception as exc:
        message = str(exc) or type(exc).__name__
        print(f"meeting file transcribe: {message}", file=sys.stderr, flush=True)
        event("error", message=message)
        return 1
    finally:
        stop.set()
        try:
            signal.signal(signal.SIGINT, prev_sigint)
            if prev_sigterm is not None and hasattr(signal, "SIGTERM"):
                signal.signal(signal.SIGTERM, prev_sigterm)
        except (ValueError, TypeError):
            pass


def main():
    global PROTOCOL_OUTPUT
    PROTOCOL_OUTPUT = sys.stdout
    sys.stdout = sys.stderr
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-type", choices=("audio", "youtube"), required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--engine", choices=("sherpa", "whisper", "funasr"), default="whisper")
    parser.add_argument("--language", choices=SUPPORTED_LANGUAGES, default="auto")
    parser.add_argument("--vocabulary", default="")
    parser.add_argument("--max-seconds", type=float, default=None)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--model", type=Path, default=MODEL)
    args = parser.parse_args()
    if len(args.vocabulary) > 1000:
        parser.error("vocabulary exceeds 1000 characters")
    if not 1 <= args.threads <= 64:
        parser.error("threads out of range")
    return run(args)


if __name__ == "__main__":
    sys.exit(main())
