"""Records every spoken line that is not Quran into web/voice/, with the free Piper Arabic voice.

pip install piper-tts, get ar_JO-kareem-medium.onnx, then: python3 record_voice.py VOICE.onnx
Needs web/data.json from web_data.py. Writes web/voice.json, {line: [file, seconds]}.
"""
import hashlib
import json
import subprocess
import sys
import wave
from pathlib import Path

from piper_tts import PiperVoice, SynthesisConfig

web = Path(__file__).resolve().parent.parent / "web"
data = json.loads((web / "data.json").read_text(encoding="utf-8"))
quran = {verse for surah in json.loads((web / "quran.json").read_text(encoding="utf-8"))["verses"] for verse in surah}
lines = [data[k] for k in ("takbir", "thana", "ruku", "sujud", "between", "tashahhud", "salawat", "closing", "salam", "qunut", "praise", "ameen", "answer")]
lines += [" ".join(data["rising"]), *data["iqamah"], *data["asma"], *data["adhkar"], *data["morning"], *data["evening"], *(line for _, dua in data["familyDua"] for line in dua)]
voice = PiperVoice.load(sys.argv[1])
folder = web / "voice"
folder.mkdir(exist_ok=True)
done = json.loads((web / "voice.json").read_text(encoding="utf-8")) if (web / "voice.json").exists() else {}
index = {}
for line in dict.fromkeys(lines):
    if line in quran:
        continue
    name = hashlib.sha1(line.encode()).hexdigest()[:10] + ".mp3"
    if line in done and (folder / name).exists():   # recorded before: keep it
        index[line] = done[line]
        continue
    spoken = ". ".join([line] * 3) if line in (data["ruku"], data["sujud"]) else line
    with wave.open("/tmp/line.wav", "wb") as out:
        voice.synthesize_wav(spoken + ".", out, syn_config=SynthesisConfig(length_scale=1.22))
    # a light room echo, even loudness and no silence at the ends
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", "/tmp/line.wav", "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,"
                    "apad=pad_dur=0.5,aecho=0.85:0.75:55|110|190:0.22|0.14|0.08,loudnorm=I=-15:TP=-1.5,aresample=44100",
                    "-ac", "1", "-b:a", "64k", str(folder / name)], check=True)
    seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(folder / name)],
                                   capture_output=True, text=True, check=True).stdout)
    index[line] = [name, round(seconds, 2)]
for old in folder.glob("*.mp3"):
    if old.name not in {name for name, _ in index.values()}:
        old.unlink()
(web / "voice.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
print(len(index), "lines", round(sum(s for _, s in index.values())), "seconds")
