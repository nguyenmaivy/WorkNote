"""Compare CPU thread counts on identical audio without changing model weights or text limits."""
import json
from pathlib import Path
import sys
import time
from types import SimpleNamespace
import wave
from array import array

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.python.meeting_funasr import load_funasr

if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    output = root / 'artifacts/meeting-m2/controlled-clips-20261028/funasr-thread-tuning.json'
    if output.exists():
        raise ValueError('Report exists')
    recognize = load_funasr(SimpleNamespace(threads=2))
    import torch
    with wave.open(str(output.parent / 'mixed.wav'), 'rb') as wav:
        samples = array('h', wav.readframes(80000))
    results = []
    for threads in (2, 4, 6, 2):
        torch.set_num_threads(threads)
        started = time.monotonic()
        text = recognize(samples)
        results.append({'threads': threads, 'seconds': time.monotonic() - started, 'text': text})
        output.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(results, ensure_ascii=True))
