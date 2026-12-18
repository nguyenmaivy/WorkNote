import sys
from array import array
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.python.meeting_segmentation import SpeechSegmenter


class SegmentTests(unittest.TestCase):
    def test_silence_is_bounded_and_not_finalized(self):
        s = SpeechSegmenter(lambda _: [])
        self.assertEqual(s.feed(array('h', [0]) * 400000, 50), [])
        self.assertLessEqual(len(s.samples), s.pre_roll)
        self.assertEqual(s.flush(), [])

    def test_endpoint_preserves_preroll_and_timestamps(self):
        s = SpeechSegmenter(lambda _: [{'start': 6000, 'end': 9000}])
        result = s.feed(array('h', [1]) * 14000, 100)
        pcm, start, end = result[0]
        self.assertEqual((start, end, len(pcm)), (980, 9100, 8120))

    def test_continuous_speech_is_bounded_without_overlap(self):
        s = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}])
        result = s.feed(array('h', [1]) * (s.max_samples + 9000), 1000)
        result.extend(s.flush())
        self.assertEqual([(a, b) for _, a, b in result],
                         [(1000, 161000), (161000, 170000)])
        self.assertEqual(sum(len(pcm) for pcm, _, _ in result), 169000)

    def test_multiple_endpoints_in_one_capture_batch(self):
        def detect(pcm):
            if len(pcm) >= 10000:
                return [{'start': 0, 'end': 4000}]
            return [{'start': 0, 'end': len(pcm)}]
        s = SpeechSegmenter(detect)
        result = s.feed(array('h', [1]) * 20000, 0)
        result.extend(s.flush())
        self.assertEqual(sum(len(pcm) for pcm, _, _ in result), 20000)
        self.assertEqual(result[-1][2], 20000)
        self.assertTrue(all(a[2] == b[1] for a, b in zip(result, result[1:])))

    def test_five_second_limit_preserves_all_continuous_audio(self):
        s = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}], max_seconds=5)
        result = s.feed(array('h', [1]) * 169000, 0) + s.flush()
        self.assertEqual([len(pcm) for pcm, _, _ in result], [80000, 80000, 9000])
        self.assertEqual([(a, b) for _, a, b in result], [(0, 80000), (80000, 160000), (160000, 169000)])
        with self.assertRaises(ValueError):
            SpeechSegmenter(max_seconds=0)

    def test_stop_flushes_short_speech_and_resets(self):
        s = SpeechSegmenter(lambda pcm: [{'start': 0, 'end': len(pcm)}])
        self.assertEqual(s.feed(array('h', [1]) * 1600, 80), [])
        self.assertEqual(s.flush()[0][1:], (80, 1680))
        self.assertEqual(s.flush(), [])
        s.feed(array('h', [1]) * 1600, 50000)
        self.assertEqual(s.flush()[0][1:], (50000, 51600))


if __name__ == '__main__':
    unittest.main()
