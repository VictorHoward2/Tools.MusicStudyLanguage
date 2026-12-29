"""Decode a bounded upload and run the installed Mandarin Whisper model."""

import io
import json
import sys

import av
import numpy as np
from faster_whisper import WhisperModel


SAMPLE_RATE = 16000


def read_audio(data, max_seconds):
    chunks = []
    samples = 0
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    with av.open(io.BytesIO(data)) as container:
        if not container.streams.audio:
            raise ValueError("no_audio")
        stream = container.streams.audio[0]
        stream.codec_context.thread_count = 1
        for frame in container.decode(stream):
            for output in resampler.resample(frame):
                samples += output.samples
                if samples > max_seconds * SAMPLE_RATE:
                    raise ValueError("duration")
                chunks.append(output.to_ndarray().ravel())
    if not chunks:
        raise ValueError("no_audio")
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def main():
    model_path, mode = sys.argv[1:]
    limits = {"file": 360, "dictation": 45, "practice": 18}
    try:
        audio = read_audio(sys.stdin.buffer.read(), limits[mode])
    except ValueError as error:
        print(json.dumps({"error": "duration" if str(error) == "duration" else "audio"}))
        return
    except av.error.FFmpegError:
        print(json.dumps({"error": "audio"}))
        return

    model = WhisperModel(model_path, device="cpu", compute_type="int8", cpu_threads=2,
                         num_workers=1, local_files_only=True)
    segments, _ = model.transcribe(audio, language="zh", beam_size=1, temperature=0,
                                   condition_on_previous_text=False, vad_filter=mode != "file")
    result = [{"start": segment.start, "end": segment.end, "text": segment.text.strip()}
              for segment in segments if segment.text.strip()]
    print(json.dumps({"segments": result}, ensure_ascii=True))


if __name__ == "__main__":
    main()
