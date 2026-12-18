"""Compare short local clips directly and through real WASAPI playback; no model downloads."""
import argparse
import gc
import hashlib
import json
from pathlib import Path
import sys
import threading
import time
from types import SimpleNamespace
from unittest.mock import patch
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.automation_meeting_youtube import reference, disagreement
from scripts.meeting_m0 import read_wav, percentile
from server.python import meeting_worker as worker


def sherpa(config):
    import numpy as np
    import sherpa_onnx
    model = sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(worker.MODEL / 'encoder-epoch-12-avg-8.int8.onnx'),
        decoder=str(worker.MODEL / 'decoder-epoch-12-avg-8.onnx'),
        joiner=str(worker.MODEL / 'joiner-epoch-12-avg-8.int8.onnx'),
        tokens=str(worker.MODEL / 'tokens.txt'), num_threads=config.threads,
        sample_rate=16000, feature_dim=80,
        decoding_method='modified_beam_search', max_active_paths=4)

    def recognize(samples):
        stream = model.create_stream()
        values = np.asarray(samples, dtype=np.float32) / 32768
        if len(values) < 1600:
            values = np.pad(values, (0, 1600 - len(values)))
        stream.accept_waveform(16000, values)
        model.decode_stream(stream)
        return stream.result.text
    return recognize


def summary(events, expected_seconds):
    finals = [e for e in events if e['type'] == 'transcript.final']
    ages = [max(0, e['elapsed_seconds'] - e['segment']['end_ms'] / 1000) for e in finals]
    return {'text': ' '.join(e['segment']['text_raw'] for e in finals),
            'final_count': len(finals),
            'final_age_p95_seconds': percentile(ages, .95) if ages else None,
            'last_final_end_seconds': max((e['segment']['end_ms'] / 1000 for e in finals), default=0),
            'expected_playback_seconds': expected_seconds,
            'gaps': [e for e in events if e['type'] == 'gap'],
            'errors': [e for e in events if e['type'] == 'error']}


def live(wav, engine, config, speech=False):
    import winsound
    done = threading.Event()
    events, meters, players = [], [], []
    ready = None
    with wave.open(str(wav), 'rb') as audio:
        seconds = audio.getnframes() / audio.getframerate()

    class Input:
        def __iter__(self):
            done.wait()
            yield '{"type":"stop"}\n'

    def emit(kind, **data):
        nonlocal ready
        now = time.monotonic()
        if kind == 'ready':
            ready = now
            def play():
                try:
                    winsound.PlaySound(str(wav.resolve()), winsound.SND_FILENAME | winsound.SND_NODEFAULT)
                    done.wait(1)
                except Exception as exc:
                    events.append({'type': 'playback.error', 'message': str(exc)})
                finally:
                    done.set()
            player = threading.Thread(target=play)
            players.append(player)
            player.start()
        if kind == 'meter':
            meters.append(data)
        else:
            events.append({'type': kind, 'elapsed_seconds': now - ready if ready is not None else None, **data})
        if kind == 'error':
            done.set()

    # Bound real playback/capture even if the backend stops producing frames.
    watchdog = threading.Timer(seconds + 120, done.set)
    watchdog.start()
    try:
        with patch.object(worker.sys, 'stdin', Input()), patch.object(worker, 'event', emit):
            code = worker.run(SimpleNamespace(**vars(config), source='system', model=worker.MODEL,
                                              device=None, final_engine=engine, segmentation='speech' if speech else 'fixed'))
    finally:
        done.set()
        watchdog.cancel()
        winsound.PlaySound(None, 0)
        for player in players:
            player.join()
    return {'exit_code': code, **summary(events, seconds), 'meter_count': len(meters),
            'events': events,
            'limitations': 'Real default-device WASAPI loopback and production Python worker; no Node/SQLite/UI. Other system audio can contaminate capture. Latency includes playback startup.'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder', type=Path)
    p.add_argument('--live', action='store_true', help='Play clips audibly and capture default system output')
    p.add_argument('--window', type=int, choices=(5, 15), default=5)
    p.add_argument('--speech', action='store_true', help='Use production Silero endpointing')
    args = p.parse_args()
    if args.live and args.window != 5:
        p.error('Live mode uses the unchanged production worker window (5 seconds)')
    selection = json.loads((args.folder / 'selection.json').read_text(encoding='utf-8'))
    output = args.folder / (('live-speech.json' if args.speech else 'live.json') if args.live else
                            ('direct-speech.json' if args.speech else f'direct-{args.window}s.json'))
    if output.exists():
        raise ValueError('Report already exists; preserve previous evidence')
    config = SimpleNamespace(threads=2, vocabulary='')
    report = {'reference_status': selection['reference_status'], 'results': []}
    for engine in ('sherpa', 'whisper'):
        recognize = None if args.live else (sherpa(config) if engine == 'sherpa' else worker.load_final_recognizer(config))
        for clip in selection['clips']:
            wav = args.folder / (clip['id'] + '.wav')
            samples = read_wav(wav)
            if not samples or len(samples) / 16000 > 90:
                raise ValueError('Expected nonempty clip of at most 90 seconds')
            ref = reference(args.folder.parent / clip['reference_file'], clip['start'], clip['end'])
            (args.folder / (clip['id'] + '.reference-uncorrected.txt')).write_text(ref, encoding='utf-8')
            result = {'clip': clip['id'], 'engine': engine, 'audio_seconds': len(samples) / 16000,
                      'wav_sha256': hashlib.sha256(wav.read_bytes()).hexdigest()}
            if args.live:
                result.update(live(wav, engine, config, args.speech))
            else:
                chunks = []
                if args.speech:
                    from server.python.meeting_segmentation import SpeechSegmenter
                    segmenter = SpeechSegmenter()
                    intervals = []
                    vad_started = time.monotonic()
                    for offset in range(0, len(samples), 320):
                        intervals.extend(segmenter.feed(samples[offset:offset + 320], offset))
                    intervals.extend(segmenter.flush())
                    result['vad_seconds'] = time.monotonic() - vad_started
                else:
                    intervals = [(samples[offset:offset + args.window * 16000], offset,
                                  min(len(samples), offset + args.window * 16000))
                                 for offset in range(0, len(samples), args.window * 16000)]
                for pcm, offset, end in intervals:
                    started = time.monotonic()
                    text = recognize(pcm)
                    chunks.append({'start_seconds': offset / 16000, 'end_seconds': end / 16000, 'text': text,
                                   'decode_seconds': time.monotonic() - started})
                elapsed = sum(c['decode_seconds'] for c in chunks)
                result.update(text=' '.join(c['text'] for c in chunks), chunks=chunks,
                              decode_seconds=elapsed, rtf=elapsed / result['audio_seconds'])
            result['uncorrected_reference_comparison'] = disagreement(ref, result['text'])
            report['results'].append(result)
            output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            print(json.dumps({k: v for k, v in result.items() if k not in ('text', 'chunks', 'events')}, ensure_ascii=True), flush=True)
        del recognize
        gc.collect()


if __name__ == '__main__':
    assert disagreement('Hello AI', 'hello AI')['reference_disagreement'] == 0
    assert summary([], 30)['final_age_p95_seconds'] is None
    assert summary([{'type': 'transcript.final', 'elapsed_seconds': 7,
                    'segment': {'end_ms': 5000, 'text_raw': 'hello'}}], 5)['text'] == 'hello'
    main()
