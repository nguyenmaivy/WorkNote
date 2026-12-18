"""Silero endpointing with pre-roll; sample positions remain on the capture timeline."""
from array import array


class SpeechSegmenter:
    max_samples = 10 * 16000
    pre_roll = 5120
    check_samples = 8192

    def __init__(self, detect=None, max_seconds=10):
        if not 1 <= max_seconds <= 10:
            raise ValueError('Speech segment limit must be between 1 and 10 seconds')
        self.max_samples = int(max_seconds * 16000)
        if detect is None:
            import numpy as np
            from faster_whisper.vad import get_speech_timestamps, VadOptions, get_vad_model
            get_vad_model()  # Fail before capture if the bundled model/runtime is missing.
            # shortcut: recheck up to 10s of context; use stateful VAD if capture CPU grows.
            options = VadOptions(min_silence_duration_ms=640, speech_pad_ms=160)
            def detect(samples):
                return get_speech_timestamps(np.asarray(samples, dtype=np.float32) / 32768,
                                             vad_options=options)
        self.detect = detect
        self.samples = array('h')
        self.start = 0
        self.checked = 0
        self.speech = False

    def feed(self, samples, start):
        if not self.samples:
            self.start = start
        self.samples.extend(samples)
        result = []
        while len(self.samples) - self.checked >= self.check_samples or len(self.samples) >= self.max_samples:
            size = min(len(self.samples), self.max_samples)
            spans = self.detect(self.samples[:size])
            self.speech = bool(spans)
            if not spans:
                # Retain onset context even when VAD has not yet triggered.
                consumed = size - self.pre_roll
                del self.samples[:consumed]
                self.start += consumed
                self.checked = self.pre_roll
                continue
            begin = max(0, spans[0]['start'] - self.pre_roll)
            end = spans[0]['end']
            if end < size - 2560 or size == self.max_samples:
                if end >= size - 2560:
                    end = size
                result.append((self.samples[begin:end], self.start + begin, self.start + end))
                del self.samples[:end]
                self.start += end
                self.checked = 0
                self.speech = False
            else:
                self.checked = size
                break
        return result

    def flush(self):
        if not self.samples:
            return []
        spans = self.detect(self.samples)
        result = []
        if spans:
            begin = max(0, spans[0]['start'] - self.pre_roll)
            result.append((self.samples[begin:], self.start + begin, self.start + len(self.samples)))
        self.samples = array('h')
        self.checked = 0
        self.speech = False
        return result
