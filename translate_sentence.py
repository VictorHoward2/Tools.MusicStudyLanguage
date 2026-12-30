import sys
from pathlib import Path

import ctranslate2
import sentencepiece


def main():
    model = Path(sys.argv[1])
    source = sentencepiece.SentencePieceProcessor(model_file=str(model / "source.spm"))
    target = sentencepiece.SentencePieceProcessor(model_file=str(model / "target.spm"))
    translator = ctranslate2.Translator(str(model), device="cpu", inter_threads=1, intra_threads=1)
    text = sys.stdin.buffer.read().decode("utf-8").strip()
    tokens = source.encode(text, out_type=str)
    translation = translator.translate_batch([tokens], beam_size=4, max_decoding_length=256)[0]
    sys.stdout.buffer.write(target.decode(translation.hypotheses[0]).encode("utf-8"))


if __name__ == "__main__":
    main()
