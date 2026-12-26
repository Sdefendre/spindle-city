"""Optional offline asset build. Run from the repo root on Apple Silicon.
Uses mlx-audio with Kokoro, numpy, ffmpeg and Node 22. No build on game load.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import numpy as np
from mlx_audio.tts.utils import load_model

repo = 'mlx-community/Kokoro-82M-bf16'
lines = json.loads(subprocess.check_output(['node', 'scripts/voices/lines.mjs']))
model = load_model(repo)
model.repo_id = repo
for line in lines:
    out = Path('dist', line['path'])
    out.parent.mkdir(exist_ok=True, parents=True)
    results = model.generate(text=line['text'], voice=line['voice'],
                             lang_code='a', speed=line['speed'])
    audio = np.concatenate([np.asarray(r.audio, dtype='float32').reshape(-1) for r in results])
    assert np.isfinite(audio).all() and np.abs(audio).max() > .01, line
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '24000',
                    '-ac', '1', '-i', '-', '-af', 'loudnorm=I=-18:TP=-2:LRA=7',
                    '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '56k', str(out)],
                   input=audio.tobytes(), check=True)
    print(out, len(audio)/24000)
# Detect dialogue or cast edits that require a fresh render.
Path('scripts/voices/script.sha256').write_text(hashlib.sha256(
    subprocess.check_output(['node', 'scripts/voices/lines.mjs'])).hexdigest()+'\n')
