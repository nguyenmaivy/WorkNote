"""Smoke FunASR final loader without recording microphone/system audio."""
from array import array
from pathlib import Path
import contextlib
import io
import json
import sys
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.python.meeting_funasr import load_funasr
from types import SimpleNamespace

if __name__ == '__main__':
    captured = io.StringIO()
    with contextlib.redirect_stdout(captured):
        recognize = load_funasr(SimpleNamespace(threads=2))
        with wave.open(str(Path(__file__).resolve().parents[1] / 'artifacts/meeting-m2/controlled-clips-20261028/mixed.wav'), 'rb') as wav:
            pcm = array('h', wav.readframes(80000))
        text = recognize(pcm)
    assert not captured.getvalue(), 'FunASR polluted protocol stdout'
    assert text.strip(), 'FunASR returned no transcript'
    print(json.dumps({'stdout_clean': True, 'text': text}, ensure_ascii=True))
