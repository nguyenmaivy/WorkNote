"""Measure FunASR production worker latency using real system playback, not microphone."""
import argparse
import json
from pathlib import Path
import sys
import time
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.evaluate_meeting_clips import live
from server.python import meeting_funasr


def main():
    root = Path(__file__).resolve().parents[1]
    folder = root / 'artifacts/meeting-m2/controlled-clips-20261028'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', default='funasr-realtime-mixed.json')
    args = parser.parse_args()
    if Path(args.output).name != args.output:
        parser.error('output must be a filename')
    output = folder / args.output
    if output.exists():
        raise ValueError('Report exists; preserve previous measurements')
    decodes = []
    original = meeting_funasr.load_funasr

    def load(args):
        recognize = original(args)
        def measured(samples):
            started = time.monotonic()
            text = recognize(samples)
            decodes.append({'audio_seconds': len(samples) / 16000,
                            'decode_seconds': time.monotonic() - started})
            return text
        return measured

    started = time.monotonic()
    with patch.object(meeting_funasr, 'load_funasr', load):
        result = live(folder / 'mixed.wav', 'funasr', SimpleNamespace(threads=2, vocabulary=''), speech=True)
    result['wall_seconds_including_load_and_stop'] = time.monotonic() - started
    result['decodes'] = decodes
    finals = [e for e in result['events'] if e['type'] == 'transcript.final']
    ready = next((e for e in result['events'] if e['type'] == 'ready'), None)
    # Approximation includes teardown; event ages start at worker ready.
    result['model_and_worker_startup_seconds'] = result['wall_seconds_including_load_and_stop'] - max(
        (e['elapsed_seconds'] for e in result['events'] if e['elapsed_seconds'] is not None), default=0) if ready else None
    result['first_final_after_ready_seconds'] = finals[0]['elapsed_seconds'] if finals else None
    result['final_ages_seconds'] = [max(0, e['elapsed_seconds'] - e['segment']['end_ms'] / 1000) for e in finals]
    result['segment_durations_seconds'] = [(e['segment']['end_ms'] - e['segment']['start_ms']) / 1000 for e in finals]
    result['stop_drain_approx_seconds'] = max(0, max(
        (e['elapsed_seconds'] for e in result['events'] if e['elapsed_seconds'] is not None), default=0) - result['expected_playback_seconds'] - 1)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in result.items() if k not in ('events', 'text')}, ensure_ascii=True), flush=True)
    if result['exit_code'] != 0 or not finals:
        raise RuntimeError('Realtime measurement failed; inspect saved events')


if __name__ == '__main__':
    main()
