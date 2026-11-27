import argparse
import json
import os
from pathlib import Path
import random
import subprocess
import sys

# The same file is used from the source checkout and at the root of the Sandbox.
if (Path(__file__).resolve().parent.parent / "train.py").exists():
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import onnx
import torch
from torch.utils.data import DataLoader
from torchvision.datasets import MNIST
from train import DigitNet, accuracy_counts, collected_data, synthetic_data


def split_upload(work, uploaded):
    rng = random.Random(42)
    training, held_out = [], []
    for two_digits in (False, True):
        group = [sample for sample in uploaded["samples"] if (sample["label"] >= 10) == two_digits]
        rng.shuffle(group)
        count = len(group) // 5
        training.extend(group[count:])
        held_out.extend(group[:count])
    if not held_out:
        return None
    for filename, samples in (("subset.json", training), ("held-out.json", held_out)):
        (work / filename).write_text(json.dumps({**uploaded, "samples": samples}), encoding="utf-8")
    return DataLoader(collected_data(work / "held-out.json"), batch_size=128)


def fit(work, data, source, output):
    env = {**os.environ, "CUDA_VISIBLE_DEVICES": "-1"}
    subprocess.run(
        [sys.executable, "-u", "train.py", "--resume", str(work / "base.pt"), "--samples-file",
         str(work / source), "--data", str(data), "--epochs", "2", "--checkpoint",
         str(work / f"{output}.pt"), "--onnx", str(work / f"{output}.onnx")],
        check=True, env=env,
    )


def scores(work, checkpoint, test):
    model = DigitNet()
    model.load_state_dict(torch.load(work / checkpoint, map_location="cpu", weights_only=True)["model"])
    pairs = accuracy_counts(model, test, torch.device("cpu"))
    return [{"correct": correct, "total": total} for correct, total in pairs]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work-dir", type=Path, default=Path("."))
    parser.add_argument("--data", type=Path, default=Path("data"))
    args = parser.parse_args()
    work = args.work_dir.resolve()
    torch.set_num_threads(min(2, len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else 2))
    uploaded = json.loads((work / "samples.json").read_text(encoding="utf-8"))
    held_out = split_upload(work, uploaded)
    held_out_report = None
    if held_out is not None:
        fit(work, args.data, "subset.json", "validation")
        held_out_report = {"before": scores(work, "base.pt", held_out), "after": scores(work, "validation.pt", held_out)}
    fit(work, args.data, "samples.json", "digits")
    benchmark = DataLoader(synthetic_data(MNIST(args.data, train=False), 3000, 2026), batch_size=128)
    artifact = work / "digits.onnx"
    onnx.checker.check_model(str(artifact), full_check=True)
    (work / "report.json").write_text(json.dumps({
        "heldOut": held_out_report,
        "synthetic": {"before": scores(work, "base.pt", benchmark), "after": scores(work, "digits.pt", benchmark)},
    }), encoding="utf-8")


if __name__ == "__main__":
    main()
