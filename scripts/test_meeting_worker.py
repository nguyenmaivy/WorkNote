import io
import json
import queue
import sys
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.python import meeting_file_transcribe as file_transcribe
from server.python import meeting_worker as worker


class WorkerTests(unittest.TestCase):
    def test_native_runtime_loaded_before_blocking_command_reader(self):
        loaded = threading.Event()
        model = MagicMock()
        def load(**kwargs):
            self.assertEqual(kwargs['decoding_method'], 'modified_beam_search')
            self.assertEqual(kwargs['max_active_paths'], 4)
            self.assertEqual(kwargs['num_threads'], 2)
            loaded.set()
            return model
        sherpa = SimpleNamespace(OfflineRecognizer=SimpleNamespace(from_transducer=load))
        class Input:
            def __iter__(self):
                if not loaded.is_set():
                    raise RuntimeError('stdin reader started before native runtime')
                yield '{"type":"stop"}\n'
        output = io.StringIO()
        with patch.dict(sys.modules, {'sherpa_onnx': sherpa, 'numpy': MagicMock()}), patch.object(Path, 'is_file', return_value=True), patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output):
            result = worker.run(SimpleNamespace(source='mic', model=worker.MODEL, threads=2))
        self.assertEqual(result, 0)
        self.assertTrue(loaded.is_set())
        self.assertNotIn('error', output.getvalue())

    def test_partial_arrives_before_stop_then_tail_is_finalized(self):
        preview = threading.Event()
        class Input:
            def __iter__(self):
                preview.wait(2)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), bytes(16000)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        events = []
        def emit(kind, **data):
            events.append({'type': kind, **data})
            if kind == 'transcript.partial':
                preview.set()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit):
            result = worker.run(SimpleNamespace(source='mic'), capture, lambda _: 'Xin chào')
        self.assertEqual(result, 0)
        self.assertTrue(preview.is_set())
        types = [e['type'] for e in events]
        self.assertLess(types.index('transcript.partial'), types.index('transcript.final'))
        self.assertEqual(types.count('transcript.final'), 1)
        self.assertEqual(events[-1]['type'], 'stopped')

    def test_whisper_silence_does_not_repeat_vocabulary(self):
        import numpy as np
        model = MagicMock()
        with patch.dict(sys.modules, {'faster_whisper': SimpleNamespace(WhisperModel=lambda *a, **kw: model)}):
            recognize = worker.load_final_recognizer(SimpleNamespace(threads=2, vocabulary='Microsoft, OpenAI'))
            self.assertEqual(recognize(np.zeros(80000, dtype=np.int16)), '')
        model.transcribe.assert_not_called()

    def test_multilingual_final_keeps_fast_sherpa_preview(self):
        preview = threading.Event()
        class Input:
            def __iter__(self):
                preview.wait(2)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), bytes(16000)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        events = []
        def emit(kind, **data):
            events.append({'type': kind, **data})
            if kind == 'transcript.partial':
                preview.set()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit):
            result = worker.run(SimpleNamespace(source='mic'), capture, lambda _: 'mai cờ rô sóp', lambda _: 'Microsoft')
        self.assertEqual(result, 0)
        self.assertEqual(next(e['segment']['text_raw'] for e in events if e['type'] == 'transcript.partial'), 'mai cờ rô sóp')
        self.assertEqual(next(e['segment']['text_raw'] for e in events if e['type'] == 'transcript.final'), 'Microsoft')

    def test_protocol_events_ignore_redirected_diagnostics(self):
        protocol, diagnostics = io.StringIO(), io.StringIO()
        with patch.object(worker, 'PROTOCOL_OUTPUT', protocol), patch.object(worker.sys, 'stdout', diagnostics):
            worker.event('ready')
            print('model diagnostics')
        self.assertEqual(json.loads(protocol.getvalue()), {'type': 'ready'})
        self.assertEqual(diagnostics.getvalue(), 'model diagnostics\n')

    def test_stereo_mix(self):
        from array import array
        self.assertEqual(list(worker.pcm_to_mono(array('h', [1000, -1000, 100, 300]).tobytes(), 2)), [0, 200])

    def test_stop_flushes_queued_tail_and_event_shapes(self):
        payload = bytes(3200)  # 100 ms of mono 16 kHz PCM16
        def capture(_args, frames):
            frames.put((time.monotonic(), payload))
            return SimpleNamespace(start_stream=lambda: None, stop_stream=lambda: None,
                                   is_active=lambda: True, close=lambda: None), 1, 16000
        class Input:
            def __iter__(self):
                time.sleep(0.05)
                yield '{"type":"stop"}\n'
        output = io.StringIO()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output):
            result = worker.run(SimpleNamespace(source='mic', threads=2, model=worker.MODEL), capture, lambda _: 'ok')
        events = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(result, 0)
        self.assertEqual(events[0], {"type": "ready"})
        final = next(item for item in events if item['type'] == 'transcript.final')['segment']
        self.assertEqual((final['revision'], final['start_ms'], final['end_ms'], final['text_raw']), (1, final['start_ms'], final['start_ms'] + 100, 'ok'))
        self.assertEqual(events[-1], {"type": "stopped"})

    def test_eof_before_capture_never_opens_stream(self):
        class Input:
            def __iter__(self):
                return
                yield
        calls, output = [], io.StringIO()
        def capture(*_):
            calls.append(True)
            raise AssertionError("capture opened after EOF")
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output):
            result = worker.run(SimpleNamespace(source='mic', threads=2, model=worker.MODEL), capture, lambda _: '')
        self.assertEqual(result, 0)
        self.assertFalse(calls)
        self.assertEqual(json.loads(output.getvalue().splitlines()[-1]), {"type": "stopped"})

    def test_timestamp_gap_splits_windows_and_reports_gap(self):
        payload = bytes(16000 * 2 * 1)  # one second
        def capture(_args, frames):
            base = time.monotonic() - 0.01
            frames.put((base, payload))
            frames.put((base + 1.2, payload))
            return SimpleNamespace(start_stream=lambda: None, stop_stream=lambda: None,
                                   is_active=lambda: True, close=lambda: None), 1, 16000
        class Input:
            def __iter__(self):
                time.sleep(0.05)
                yield '{"type":"stop"}\n'
        output = io.StringIO()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output):
            result = worker.run(SimpleNamespace(source='system', threads=2, model=worker.MODEL), capture, lambda _: 'speech')
        events = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(result, 0)
        self.assertTrue(any(e['type'] == 'gap' and e['reason'] == 'capture_timeline_gap' for e in events))
        segments = [e['segment'] for e in events if e['type'] == 'transcript.final']
        self.assertEqual(len(segments), 2)
        self.assertGreater(segments[1]['start_ms'], segments[0]['end_ms'])

    def test_slow_decode_does_not_block_capture_or_live_transcript(self):
        decoding, consumed, live = threading.Event(), threading.Event(), threading.Event()
        payload = bytes(640)  # 20 ms at 16 kHz
        producers = []
        def capture(_args, frames):
            base = time.monotonic()
            frames.put((base, bytes(worker.WINDOW * 2)))
            def produce():
                if not decoding.wait(2):
                    return
                for i in range(150):
                    frames.put((base + 5 + i * .02, payload), timeout=2)
                # The final marker must be consumed while decode is still blocked.
                frames.put((base + 8, payload), timeout=2)
            producer = threading.Thread(target=produce)
            producers.append(producer)
            producer.start()
            return SimpleNamespace(close=lambda: None), 1, 16000
        def recognize(samples):
            if len(samples) == worker.WINDOW:
                decoding.set()
                if not consumed.wait(2):
                    raise RuntimeError('capture blocked behind inference')
            return 'Tiếng Việt đầy đủ'
        class Input:
            def __iter__(self):
                live.wait(4)
                yield '{"type":"stop"}\n'
        events = []
        def emit(kind, **data):
            events.append({'type': kind, **data})
            if kind == 'transcript.final':
                live.set()
        original_mix = worker.pcm_to_mono
        count = 0
        def mix(data, channels):
            nonlocal count
            count += 1
            if count == 152:
                consumed.set()
            return original_mix(data, channels)
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit), patch.object(worker, 'pcm_to_mono', mix):
            result = worker.run(SimpleNamespace(source='system', threads=2, model=worker.MODEL), capture, recognize)
        for producer in producers:
            producer.join(3)
        self.assertEqual(result, 0)
        self.assertTrue(consumed.is_set())
        self.assertTrue(live.is_set())
        segments = [e['segment'] for e in events if e['type'] == 'transcript.final']
        self.assertEqual(len(segments), 2)
        self.assertEqual(segments[0]['end_ms'], segments[1]['start_ms'])
        self.assertEqual(segments[1]['end_ms'] - segments[0]['start_ms'], 8020)
        self.assertFalse(any(e['type'] in ('error', 'gap') for e in events))
        self.assertEqual(events[-1]['type'], 'stopped')

    def test_bounded_decode_backlog_fails_explicitly(self):
        release, finished = threading.Event(), threading.Event()
        class Input:
            def __iter__(self):
                finished.wait(3)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            base = time.monotonic()
            for i in range(5):
                frames.put((base + i * 5, bytes(worker.WINDOW * 2)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        def recognize(_samples):
            release.wait(3)
            return 'speech'
        events = []
        def emit(kind, **data):
            events.append({'type': kind, **data})
            if kind == 'error':
                release.set()
                finished.set()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit):
            result = worker.run(SimpleNamespace(source='mic'), capture, recognize)
        self.assertEqual(result, 1)
        self.assertTrue(any(e['type'] == 'gap' and 'backlog' in e['reason'] for e in events))
        self.assertEqual(events[-1]['type'], 'error')
        self.assertFalse(any(e['type'] == 'stopped' for e in events))

    def test_recognizer_error_is_not_reported_as_success(self):
        class Input:
            def __iter__(self):
                time.sleep(.05)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), bytes(3200)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        def recognize(_samples):
            raise RuntimeError('decoder failed')
        output = io.StringIO()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output):
            result = worker.run(SimpleNamespace(source='mic'), capture, recognize)
        events = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(result, 1)
        self.assertEqual(events[-1], {'type': 'error', 'message': 'decoder failed'})
        self.assertFalse(any(e['type'] == 'stopped' for e in events))

    def test_capture_overflow_reports_loss_and_closes_stream(self):
        finished = threading.Event()
        stream = SimpleNamespace(close=MagicMock())
        class Input:
            def __iter__(self):
                finished.wait(2)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), bytes(3200), True))
            return stream, 1, 16000
        events = []
        def emit(kind, **data):
            events.append({'type': kind, **data})
            if kind == 'error':
                finished.set()
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit):
            result = worker.run(SimpleNamespace(source='mic'), capture, lambda _: 'speech')
        self.assertEqual(result, 1)
        self.assertTrue(any(e['type'] == 'gap' and 'overflow' in e['reason'].lower() for e in events))
        self.assertEqual(events[-1]['type'], 'error')
        self.assertFalse(any(e['type'] == 'stopped' for e in events))
        stream.close.assert_called_once()

    def test_speech_mode_flushes_tail_on_stop(self):
        from array import array
        from server.python.meeting_segmentation import SpeechSegmenter
        segmenter = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}])
        class Input:
            def __iter__(self):
                time.sleep(.05)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), array('h', [1000] * 1600).tobytes()))
            return SimpleNamespace(close=lambda: None), 1, 16000
        events = []
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', lambda kind, **data: events.append({'type': kind, **data})), patch('server.python.meeting_segmentation.SpeechSegmenter', return_value=segmenter):
            result = worker.run(SimpleNamespace(source='mic', segmentation='speech'), capture, lambda _: 'speech')
        self.assertEqual(result, 0)
        self.assertEqual(sum(e['type'] == 'transcript.final' for e in events), 1)
        self.assertEqual(events[-1]['type'], 'stopped')

    def test_funasr_uses_shorter_endpoint_limit(self):
        from server.python.meeting_segmentation import SpeechSegmenter
        segmenter = SpeechSegmenter(lambda _: [], max_seconds=5)
        class Input:
            def __iter__(self):
                time.sleep(.05)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            frames.put((time.monotonic(), bytes(3200)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event'), patch('server.python.meeting_segmentation.SpeechSegmenter', return_value=segmenter) as factory:
            result = worker.run(SimpleNamespace(source='system', segmentation='speech', final_engine='funasr'), capture, lambda _: '', lambda _: '')
        self.assertEqual(result, 0)
        factory.assert_called_once_with(max_seconds=5)

    def test_speech_mode_gap_does_not_join_missing_audio(self):
        from server.python.meeting_segmentation import SpeechSegmenter
        segmenter = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}])
        class Input:
            def __iter__(self):
                time.sleep(.05)
                yield '{"type":"stop"}\n'
        def capture(_args, frames):
            base = time.monotonic()
            frames.put((base, bytes(3200)))
            frames.put((base + 1, bytes(3200)))
            return SimpleNamespace(close=lambda: None), 1, 16000
        events = []
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', lambda kind, **data: events.append({'type': kind, **data})), patch('server.python.meeting_segmentation.SpeechSegmenter', return_value=segmenter):
            result = worker.run(SimpleNamespace(source='mic', segmentation='speech'), capture, lambda _: 'speech')
        self.assertEqual(result, 0)
        finals = [e['segment'] for e in events if e['type'] == 'transcript.final']
        self.assertEqual(len(finals), 2)
        self.assertGreater(finals[1]['start_ms'], finals[0]['end_ms'])
        self.assertTrue(any(e['type'] == 'gap' for e in events))

    def test_invalid_command_is_reported(self):
        class Input:
            def __iter__(self):
                yield '{"type":"start"}\n'
        output, stderr = io.StringIO(), io.StringIO()
        def capture(_args, _frames):
            return SimpleNamespace(start_stream=lambda: None, stop_stream=lambda: None,
                                   is_active=lambda: True, close=lambda: None), 1, 16000
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker.sys, 'stdout', output), patch.object(worker.sys, 'stderr', stderr):
            result = worker.run(SimpleNamespace(source='mic', threads=2, model=worker.MODEL), capture, lambda _: '')
        self.assertEqual(result, 1)
        self.assertEqual(json.loads(output.getvalue().splitlines()[-1])['type'], 'error')

    def test_language_arg_validation_and_whisper_language_hint(self):
        import numpy as np
        model = MagicMock()
        model.transcribe.return_value = ([SimpleNamespace(text='こんにちは')], None)
        speech = np.full(1600, 1000, dtype=np.int16)
        with patch.dict(sys.modules, {'faster_whisper': SimpleNamespace(WhisperModel=lambda *a, **kw: model)}):
            auto_rec = worker.load_final_recognizer(SimpleNamespace(threads=2, vocabulary='', language='auto'))
            self.assertEqual(auto_rec(speech), 'こんにちは')
            self.assertIsNone(model.transcribe.call_args.kwargs['language'])

            ja_rec = worker.load_final_recognizer(SimpleNamespace(threads=2, vocabulary='', language='ja'))
            self.assertEqual(ja_rec(speech), 'こんにちは')
            self.assertEqual(model.transcribe.call_args.kwargs['language'], 'ja')

            en_rec = worker.load_final_recognizer(SimpleNamespace(threads=2, vocabulary='', language='en'))
            en_rec(speech)
            self.assertEqual(model.transcribe.call_args.kwargs['language'], 'en')

            with self.assertRaises(ValueError):
                worker.load_final_recognizer(SimpleNamespace(threads=2, vocabulary='', language='xx'))

        with patch.object(worker, 'PROTOCOL_OUTPUT', None), patch.object(sys, 'stdout', io.StringIO()), patch.object(sys, 'argv', ['meeting_worker.py', '--source', 'mic', '--language', 'invalid']), patch.object(sys, 'stderr', io.StringIO()):
            with self.assertRaises(SystemExit) as ctx:
                worker.main()
            self.assertEqual(ctx.exception.code, 2)

        with patch.object(worker, 'PROTOCOL_OUTPUT', None), patch.object(sys, 'stdout', io.StringIO()), patch.object(sys, 'argv', ['meeting_worker.py', '--source', 'mic', '--language', 'ja']), patch.object(worker, 'run', return_value=0) as run_mock:
            self.assertEqual(worker.main(), 0)
            self.assertEqual(run_mock.call_args.args[0].language, 'ja')

    def test_preview_skipped_for_non_vi_whisper_and_kept_for_vi(self):
        class Input:
            def __init__(self, done):
                self.done = done

            def __iter__(self):
                self.done.wait(2)
                yield '{"type":"stop"}\n'

        def make_capture():
            def capture(_args, frames):
                frames.put((time.monotonic(), bytes(16000)))
                return SimpleNamespace(close=lambda: None), 1, 16000
            return capture

        # Non-VI Whisper: Sherpa preview must not be imported/loaded or emitted; meter & final still emit.
        done_ja = threading.Event()
        events_ja = []

        def emit_ja(kind, **data):
            events_ja.append({'type': kind, **data})
            if kind == 'meter':
                done_ja.set()

        sherpa_guard = SimpleNamespace(OfflineRecognizer=SimpleNamespace(from_transducer=MagicMock(side_effect=AssertionError('Sherpa should not load'))))
        with patch.dict(sys.modules, {'sherpa_onnx': sherpa_guard}), patch.object(worker.sys, 'stdin', Input(done_ja)), patch.object(worker, 'event', emit_ja):
            res_ja = worker.run(
                SimpleNamespace(source='mic', final_engine='whisper', language='ja', model=worker.MODEL, threads=2),
                make_capture(),
                None,
                lambda _: 'こんにちは',
            )
        self.assertEqual(res_ja, 0)
        sherpa_guard.OfflineRecognizer.from_transducer.assert_not_called()
        self.assertFalse(any(e['type'] == 'transcript.partial' for e in events_ja))
        self.assertTrue(any(e['type'] == 'meter' for e in events_ja))
        self.assertEqual([e['segment']['text_raw'] for e in events_ja if e['type'] == 'transcript.final'], ['こんにちは'])

        # VI Whisper: Sherpa preview stays enabled.
        done_vi = threading.Event()
        events_vi = []

        def emit_vi(kind, **data):
            events_vi.append({'type': kind, **data})
            if kind == 'transcript.partial':
                done_vi.set()

        with patch.object(worker.sys, 'stdin', Input(done_vi)), patch.object(worker, 'event', emit_vi):
            res_vi = worker.run(
                SimpleNamespace(source='mic', final_engine='whisper', language='vi', model=worker.MODEL, threads=2),
                make_capture(),
                lambda _: 'xin chao',
                lambda _: 'Xin chào',
            )
        self.assertEqual(res_vi, 0)
        self.assertTrue(any(e['type'] == 'transcript.partial' for e in events_vi))
        self.assertEqual([e['segment']['text_raw'] for e in events_vi if e['type'] == 'transcript.final'], ['Xin chào'])

    def test_system_loopback_idle_flush_suppresses_short_gap_but_reports_prolonged_stall(self):
        from array import array
        from server.python.meeting_segmentation import SpeechSegmenter

        segmenter = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}])
        clock_lock = threading.Lock()
        now = 100.0

        def fake_monotonic():
            with clock_lock:
                return now

        def set_now(val):
            nonlocal now
            with clock_lock:
                now = val

        stage_idle_flushed = threading.Event()
        stage_second_flushed = threading.Event()
        stop_ready = threading.Event()
        payload = array('h', [1000] * 8000).tobytes()  # 500ms at 16kHz (below check_samples=8192)
        finals_count = 0

        def capture(_args, frames):
            frames.put((100.0, payload))

            def produce():
                if not stage_idle_flushed.wait(3):
                    return
                # Resume after 2.5s (< 15s) -> should NOT emit capture_timeline_gap
                set_now(102.5)
                frames.put((102.5, payload))
                if not stage_second_flushed.wait(3):
                    return
                # Prolonged stall >= 15s -> SHOULD emit capture_timeline_gap
                set_now(120.5)
                frames.put((120.5, payload))
                stop_ready.set()

            threading.Thread(target=produce, daemon=True).start()
            return SimpleNamespace(is_active=lambda: True, close=lambda: None), 1, 16000

        events = []

        def emit(kind, **data):
            nonlocal finals_count
            events.append({'type': kind, **data})
            if kind == 'transcript.final':
                finals_count += 1
                if finals_count == 1:
                    stage_idle_flushed.set()
                elif finals_count == 2:
                    stage_second_flushed.set()

        # Advance virtual clock once frames are empty so >=1s idle flush triggers immediately
        real_queue_cls = queue.Queue

        class ClockQueue(real_queue_cls):
            def get(self, block=True, timeout=None):
                try:
                    return super().get(block=block, timeout=0.01 if timeout else timeout)
                except queue.Empty:
                    with clock_lock:
                        nonlocal now
                        now += 1.2
                    raise

        class Input:
            def __iter__(self):
                stop_ready.wait(4)
                time.sleep(0.05)
                yield '{"type":"stop"}\n'

        with (
            patch.object(worker, 'time', SimpleNamespace(monotonic=fake_monotonic)),
            patch.object(worker.queue, 'Queue', ClockQueue),
            patch.object(worker.sys, 'stdin', Input()),
            patch.object(worker, 'event', emit),
            patch('server.python.meeting_segmentation.SpeechSegmenter', return_value=segmenter),
        ):
            res = worker.run(
                SimpleNamespace(source='system', segmentation='speech', final_engine='whisper', language='en', threads=2, model=worker.MODEL),
                capture,
                None,
                lambda _: 'segment',
            )

        self.assertEqual(res, 0)
        finals = [e['segment'] for e in events if e['type'] == 'transcript.final']
        self.assertEqual(len(finals), 3)
        timeline_gaps = [e for e in events if e['type'] == 'gap' and e['reason'] == 'capture_timeline_gap']
        self.assertEqual(len(timeline_gaps), 1)
        self.assertGreaterEqual(timeline_gaps[0]['end_ms'] - timeline_gaps[0]['start_ms'], 15000)


class FileTranscribeTests(unittest.TestCase):
    def test_extract_youtube_id_and_canonical_url(self):
        self.assertEqual(file_transcribe.extract_youtube_id('https://www.youtube.com/watch?v=eG5RpppF-Xo&t=10s'), 'eG5RpppF-Xo')
        self.assertEqual(file_transcribe.extract_youtube_id('https://youtu.be/Kml4bT44fS4?si=WGix'), 'Kml4bT44fS4')
        self.assertEqual(file_transcribe.extract_youtube_id('https://www.youtube.com/live/eG5RpppF-Xo?si=abc'), 'eG5RpppF-Xo')
        self.assertEqual(file_transcribe.extract_youtube_id('https://www.youtube.com/shorts/abcdefghijk'), 'abcdefghijk')
        self.assertIsNone(file_transcribe.extract_youtube_id('https://example.com/video'))
        self.assertEqual(file_transcribe.canonical_youtube_url('https://youtu.be/Kml4bT44fS4'), 'https://www.youtube.com/watch?v=Kml4bT44fS4')
        with self.assertRaises(ValueError):
            file_transcribe.canonical_youtube_url('https://example.com/not-youtube')

    def test_run_youtube_streams_finals_and_cleans_temp_dir(self):
        from array import array
        from server.python.meeting_segmentation import SpeechSegmenter

        seen = {}
        temp_dirs = []

        def fake_download(url, temp_dir, max_seconds):
            seen['url'] = url
            seen['max_seconds'] = max_seconds
            temp_dirs.append(Path(temp_dir))
            audio = Path(temp_dir) / 'clip.webm'
            audio.write_bytes(b'dummy')
            return audio

        def fake_decode(audio_path, max_seconds, stop_event):
            seen['decoded_path'] = audio_path
            yield array('h', [500] * 16000), 0

        events = []

        class Input:
            def __iter__(self):
                return iter(())

        args = SimpleNamespace(
            source_type='youtube',
            input='https://youtu.be/eG5RpppF-Xo?si=abc',
            engine='whisper',
            language='en',
            vocabulary='',
            max_seconds=30.0,
            threads=2,
            model=file_transcribe.MODEL,
        )
        with patch.object(file_transcribe.sys, 'stdin', Input()), patch.object(file_transcribe, 'event', lambda kind, **data: events.append({'type': kind, **data})):
            res = file_transcribe.run(
                args,
                recognizer_factory=lambda _a: (lambda _pcm: ('Hello Kaggle', 'en')),
                segmenter_factory=lambda _a: SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}]),
                download_fn=fake_download,
                decode_fn=fake_decode,
            )

        self.assertEqual(res, 0)
        self.assertEqual(seen['url'], 'https://www.youtube.com/watch?v=eG5RpppF-Xo')
        self.assertEqual(seen['max_seconds'], 30.0)
        self.assertFalse(temp_dirs[0].exists())
        self.assertEqual([e['type'] for e in events], ['ready', 'transcript.final', 'done'])
        self.assertEqual(events[1]['text'], 'Hello Kaggle')
        self.assertEqual(events[1]['language'], 'en')

    def test_run_audio_error_and_missing_file_cleanup(self):
        events = []

        class Input:
            def __iter__(self):
                return iter(())

        missing_args = SimpleNamespace(
            source_type='audio',
            input=str(Path(__file__).parent / 'does-not-exist-12345.wav'),
            engine='whisper',
            language='ja',
            vocabulary='',
            max_seconds=None,
            threads=2,
            model=file_transcribe.MODEL,
        )
        with patch.object(file_transcribe.sys, 'stdin', Input()), patch.object(file_transcribe, 'event', lambda kind, **data: events.append({'type': kind, **data})):
            res = file_transcribe.run(missing_args, recognizer_factory=lambda _a: (lambda _pcm: ('', 'ja')))
        self.assertEqual(res, 1)
        self.assertEqual(events[-1]['type'], 'error')
        self.assertIn('Audio file not found', events[-1]['message'])

        # Decoder error on existing temp audio still cleans temp directory and emits error
        import tempfile
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf:
            tmp_audio = Path(tf.name)
        try:
            err_events = []

            def failing_decode(*_):
                raise RuntimeError('corrupt audio stream')

            args = SimpleNamespace(
                source_type='audio',
                input=str(tmp_audio),
                engine='whisper',
                language='ja',
                vocabulary='',
                max_seconds=None,
                threads=2,
                model=file_transcribe.MODEL,
            )
            with patch.object(file_transcribe.sys, 'stdin', Input()), patch.object(file_transcribe, 'event', lambda kind, **data: err_events.append({'type': kind, **data})):
                res = file_transcribe.run(
                    args,
                    recognizer_factory=lambda _a: (lambda _pcm: ('', 'ja')),
                    segmenter_factory=lambda _a: MagicMock(),
                    decode_fn=failing_decode,
                )
            self.assertEqual(res, 1)
            self.assertEqual([e['type'] for e in err_events], ['ready', 'error'])
            self.assertIn('corrupt audio stream', err_events[1]['message'])
        finally:
            tmp_audio.unlink(missing_ok=True)

    def test_download_youtube_audio_cookie_env_options(self):
        import os
        import tempfile

        seen_opts = []

        class FakeYDL:
            def __init__(self, opts):
                seen_opts.append(opts)
                self._opts = opts

            def __enter__(self):
                return self

            def __exit__(self, *_exc):
                return False

            def download(self, urls):
                out_dir = Path(self._opts["outtmpl"]).parent
                (out_dir / "sample.m4a").write_bytes(b"audio-bytes")

        fake_ytdlp = SimpleNamespace(YoutubeDL=FakeYDL)
        fake_utils = SimpleNamespace(download_range_func=lambda *_a, **_kw: "range")

        with tempfile.TemporaryDirectory() as td, patch.dict(
            sys.modules, {"yt_dlp": fake_ytdlp, "yt_dlp.utils": fake_utils}
        ):
            with patch.dict(os.environ, {}, clear=False):
                os.environ.pop("WORKNOTE_YTDLP_COOKIEFILE", None)
                os.environ.pop("WORKNOTE_YTDLP_COOKIES_FROM_BROWSER", None)
                file_transcribe.download_youtube_audio("https://www.youtube.com/watch?v=eG5RpppF-Xo", td)
            self.assertNotIn("cookiefile", seen_opts[-1])
            self.assertNotIn("cookiesfrombrowser", seen_opts[-1])

            with patch.dict(os.environ, {"WORKNOTE_YTDLP_COOKIES_FROM_BROWSER": "chrome:Profile 1"}, clear=False):
                os.environ.pop("WORKNOTE_YTDLP_COOKIEFILE", None)
                file_transcribe.download_youtube_audio("https://www.youtube.com/watch?v=eG5RpppF-Xo", td)
            self.assertEqual(seen_opts[-1]["cookiesfrombrowser"], ("chrome", "Profile 1"))
            self.assertNotIn("cookiefile", seen_opts[-1])

            with patch.dict(
                os.environ,
                {
                    "WORKNOTE_YTDLP_COOKIES_FROM_BROWSER": "chrome",
                    "WORKNOTE_YTDLP_COOKIEFILE": "C:/temp/youtube-cookies.txt",
                },
                clear=False,
            ):
                file_transcribe.download_youtube_audio("https://www.youtube.com/watch?v=eG5RpppF-Xo", td)
            self.assertEqual(seen_opts[-1]["cookiefile"], "C:/temp/youtube-cookies.txt")
            self.assertNotIn("cookiesfrombrowser", seen_opts[-1])


if __name__ == '__main__':
    unittest.main()
