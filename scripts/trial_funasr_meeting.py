"""Isolated CPU trial with pinned weights and explicitly reviewed custom source."""
import argparse
import importlib.util
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import types
import tempfile


def load_source(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', type=Path)
    p.add_argument('model', type=Path)
    p.add_argument('clips', type=Path)
    p.add_argument('--window', type=int, choices=(5, 10), help='Compare fixed windows instead of whole clips')
    args = p.parse_args()
    output = args.clips / (f'funasr-{args.window}s.json' if args.window else 'funasr-trial.json')
    if output.exists():
        raise ValueError('Trial report already exists')
    digest = hashlib.sha256()
    with (args.model / 'model.pt').open('rb') as checkpoint:
        for block in iter(lambda: checkpoint.read(8 * 1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != '36e34a56990559c948af0624b59b1d27fcc091c2df43412ab7fd648f3951d6ba':
        raise ValueError('Checkpoint differs from the pinned Hugging Face LFS object')
    os.environ['TORCH_FORCE_WEIGHTS_ONLY_LOAD'] = '1'
    os.environ['HF_HUB_OFFLINE'] = '1'
    # Downloaded source never becomes an import search directory.
    load_source('ctc', args.source.resolve() / 'ctc.py')
    tools = types.ModuleType('tools')
    tools.__path__ = []
    sys.modules['tools'] = tools
    load_source('tools.utils', args.source.resolve() / 'tools/utils.py')
    load_source('reviewed_funasr_model', args.source.resolve() / 'model.py')
    from funasr import AutoModel
    import torch
    torch.set_num_threads(2)
    started = time.monotonic()
    model = AutoModel(model=str(args.model.resolve()), hub='hf', device='cpu', disable_update=True,
                      trust_remote_code=False, ncpu=2,
                      llm_conf={'init_param_path': str(args.model.resolve() / 'Qwen3-0.6B'), 'llm_dtype': 'fp32'},
                      tokenizer_conf={'init_param_path': str(args.model.resolve() / 'Qwen3-0.6B')})
    import importlib.metadata
    report = {'runtime': {name: importlib.metadata.version(name) for name in ('torch', 'torchaudio', 'funasr', 'transformers')},
              'model': 'FunAudioLLM/Fun-ASR-MLT-Nano-2512',
              'revision': '2c088f535108689beff7e11cdc3d792af7d56552',
              'device': 'cpu', 'threads': 2, 'load_seconds': time.monotonic() - started,
              'reference_status': 'Uncorrected captions; not ground truth', 'results': []}
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from scripts.automation_meeting_youtube import disagreement
    for name in ('english', 'vietnamese', 'mixed'):
        import wave
        import numpy as np
        with wave.open(str(args.clips / (name + '.wav')), 'rb') as wav:
            if wav.getparams()[:3] != (1, 2, 16000):
                raise ValueError('Expected mono PCM16 16k WAV')
            samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype='<i2').astype(np.float32) / 32768
        window = args.window * 16000 if args.window else len(samples)
        chunks = []
        for offset in range(0, len(samples), window):
            with tempfile.TemporaryDirectory(prefix='funasr-clip-') as temporary:
                chunk_path = Path(temporary) / 'input.wav'
                with wave.open(str(chunk_path), 'wb') as chunk_wav:
                    chunk_wav.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
                    chunk_wav.writeframes((samples[offset:offset + window] * 32768).astype('<i2').tobytes())
                started = time.monotonic()
                result = model.generate(input=str(chunk_path), cache={}, batch_size=1)
            chunks.append({'start_seconds': offset / 16000,
                           'text': ' '.join(item['text'] for item in result),
                           'decode_seconds': time.monotonic() - started})
        elapsed = sum(c['decode_seconds'] for c in chunks)
        text = ' '.join(c['text'] for c in chunks)
        reference = (args.clips / (name + '.reference-uncorrected.txt')).read_text(encoding='utf-8')
        row = {'clip': name, 'text': text, 'decode_seconds': elapsed,
               'audio_seconds': len(samples) / 16000, 'rtf': elapsed / (len(samples) / 16000), 'chunks': chunks,
               'comparison': disagreement(reference, text)}
        report['results'].append(row)
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(row, ensure_ascii=True), flush=True)


if __name__ == '__main__':
    main()
