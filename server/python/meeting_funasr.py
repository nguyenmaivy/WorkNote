"""Experimental local FunASR final recognizer using the reviewed, pinned trial assets."""
import contextlib
import hashlib
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import types
import wave

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'artifacts/meeting-m2/funasr-source-review-20261028'
MODEL = ROOT / 'artifacts/meeting-m2/funasr-mlt-weights-20261028'


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)


def load_funasr(args):
    os.environ['TORCH_FORCE_WEIGHTS_ONLY_LOAD'] = '1'
    os.environ['HF_HUB_OFFLINE'] = '1'
    digest = hashlib.sha256()
    with (MODEL / 'model.pt').open('rb') as checkpoint:
        for block in iter(lambda: checkpoint.read(8 * 1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != '36e34a56990559c948af0624b59b1d27fcc091c2df43412ab7fd648f3951d6ba':
        raise ValueError('FunASR checkpoint hash mismatch')
    with contextlib.redirect_stdout(sys.stderr):
        load_module('ctc', SOURCE / 'ctc.py')
        tools = types.ModuleType('tools')
        tools.__path__ = []
        sys.modules['tools'] = tools
        load_module('tools.utils', SOURCE / 'tools/utils.py')
        load_module('reviewed_funasr_model', SOURCE / 'model.py')
        import torch
        from funasr import AutoModel
        torch.set_num_threads(args.threads)
        model = AutoModel(model=str(MODEL), hub='hf', device='cpu', disable_update=True,
                          trust_remote_code=False, ncpu=args.threads,
                          llm_conf={'init_param_path': str(MODEL / 'Qwen3-0.6B'), 'llm_dtype': 'fp32'},
                          tokenizer_conf={'init_param_path': str(MODEL / 'Qwen3-0.6B')})

    def recognize(samples):
        with tempfile.TemporaryDirectory(prefix='worknote-funasr-') as temporary:
            path = Path(temporary) / 'audio.wav'
            with wave.open(str(path), 'wb') as wav:
                wav.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
                pcm = samples[:]
                if sys.byteorder != 'little':
                    pcm.byteswap()
                wav.writeframes(pcm.tobytes())
            # FunASR prints progress/checkpoint diagnostics; stdout belongs to JSONL only.
            with contextlib.redirect_stdout(sys.stderr):
                result = model.generate(input=str(path), cache={}, batch_size=1)
            return ' '.join(item['text'] for item in result)
    return recognize
