import argparse
import base64
import binascii
import json
import os
from pathlib import Path
from uuid import uuid4

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset
from torchvision.datasets import MNIST


WIDTH, HEIGHT, PADDING = 80, 48, 4
NO_SECOND_DIGIT = 10


def normalize(image):
    y, x = np.nonzero(image)
    if not x.size:
        return np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    cropped = image[y.min():y.max() + 1, x.min():x.max() + 1]
    height, width = cropped.shape
    scale = min((WIDTH - 2 * PADDING) / width, (HEIGHT - 2 * PADDING) / height)
    resized = Image.fromarray(cropped).resize(
        (max(1, int(width * scale + 0.5)), max(1, int(height * scale + 0.5))),
        Image.Resampling.BILINEAR,
    )
    result = Image.new("L", (WIDTH, HEIGHT))
    result.paste(resized, ((WIDTH - resized.width) // 2, (HEIGHT - resized.height) // 2))
    return np.asarray(result)


def prepare_digit(pixels, rng):
    digit = Image.fromarray(pixels)
    digit = digit.crop(digit.getbbox())
    height = int(rng.integers(24, 39))
    width = max(3, round(digit.width * height / digit.height * rng.uniform(0.8, 1.2)))
    digit = digit.resize((width, height), Image.Resampling.BILINEAR)
    digit = digit.rotate(rng.uniform(-12, 12), Image.Resampling.BILINEAR, expand=True)
    thickness = rng.random()
    if thickness < 0.25:
        digit = digit.filter(ImageFilter.MaxFilter(3))
    elif thickness < 0.35:
        thinned = digit.filter(ImageFilter.MinFilter(3))
        if thinned.getbbox():
            digit = thinned
    return np.asarray(digit.crop(digit.getbbox()))


def draw_one(rng):
    digit = Image.new("L", (42, 48))
    draw = ImageDraw.Draw(digit)
    top = (int(rng.integers(16, 25)), int(rng.integers(7, 12)))
    bottom = (int(top[0] + rng.integers(-5, 6)), int(rng.integers(34, 43)))
    stroke = [top, bottom]
    if rng.random() < 0.7:
        stroke.insert(0, (top[0] - int(rng.integers(3, 12)), top[1] + int(rng.integers(3, 12))))
    thickness = int(rng.integers(2, 6))
    draw.line(stroke, fill=255, width=thickness, joint="curve")
    if rng.random() < 0.25:
        draw.line(((bottom[0] - 7, bottom[1]), (bottom[0] + 7, bottom[1])), fill=255, width=thickness)
    return np.asarray(digit.crop(digit.getbbox()))


def compose(digits, rng):
    if len(digits) == 1:
        return normalize(digits[0])
    left, right = digits
    gap = int(rng.integers(-2, 13))
    if rng.random() < 0.25:
        gap = round(min(left.shape[0], right.shape[0]) * rng.uniform(0.35, 0.75))
    offset = int(rng.integers(-6, 7))
    left_y, right_y = max(0, -offset), max(0, offset)
    right_x = left.shape[1] + gap
    image = np.zeros((
        max(left_y + left.shape[0], right_y + right.shape[0]),
        max(left.shape[1], right_x + right.shape[1]),
    ), dtype=np.uint8)
    image[left_y:left_y + left.shape[0], :left.shape[1]] = left
    area = image[right_y:right_y + right.shape[0], right_x:right_x + right.shape[1]]
    np.maximum(area, right, out=area)
    return normalize(image)


def target(value):
    return (value, NO_SECOND_DIGIT) if value < 10 else divmod(value, 10)


def synthetic_data(source, count, seed, alternate_ones=False):
    rng = np.random.default_rng(seed)
    pixels, labels = source.data.numpy(), source.targets.numpy()
    pools = [pixels[labels == digit] for digit in range(10)]
    images = np.empty((count, HEIGHT, WIDTH), dtype=np.uint8)
    values = np.concatenate((
        np.arange(count // 2) % 10,
        10 + np.arange(count - count // 2) % 90,
    ))
    rng.shuffle(values)
    for index, value in enumerate(values):
        images_for_value = []
        for digit in map(int, str(value)):
            if alternate_ones and digit == 1 and rng.random() < 0.35:
                images_for_value.append(draw_one(rng))
            else:
                pool = pools[digit]
                images_for_value.append(prepare_digit(pool[rng.integers(len(pool))], rng))
        images[index] = compose(images_for_value, rng)
    print(f"Prepared {count:,} synthetic samples", flush=True)
    return TensorDataset(torch.from_numpy(images), torch.tensor([target(value) for value in values]))


def collected_data(path):
    export = json.loads(path.read_text(encoding="utf-8"))
    if (export.get("version"), export.get("width"), export.get("height")) != (1, WIDTH, HEIGHT):
        raise ValueError(f"{path}: expected a version 1 export with {WIDTH}×{HEIGHT} images")
    images, labels = [], []
    for index, sample in enumerate(export["samples"], start=1):
        label = sample.get("label")
        if type(label) is not int or not 0 <= label <= 99:
            raise ValueError(f"{path}: invalid label in sample {index}")
        try:
            pixels = np.frombuffer(base64.b64decode(sample["pixels"], validate=True), dtype=np.uint8)
        except (binascii.Error, KeyError, TypeError) as error:
            raise ValueError(f"{path}: invalid pixels in sample {index}") from error
        if pixels.size != WIDTH * HEIGHT or not pixels.any():
            raise ValueError(f"{path}: invalid image in sample {index}")
        images.append(pixels.reshape(HEIGHT, WIDTH))
        labels.append(target(label))
    if not images:
        raise ValueError(f"{path}: no samples")
    return TensorDataset(torch.from_numpy(np.stack(images)), torch.tensor(labels))


class DigitNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 16, 5, padding=2), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(16, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 48, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Flatten(), nn.Linear(48 * 6 * 10, 96), nn.ReLU(),
        )
        self.first = nn.Linear(96, 10)
        self.second = nn.Linear(96, 11)

    def forward(self, image):
        features = self.features(image)
        return self.first(features), self.second(features)


def accuracy_counts(model, loader, device):
    model.eval()
    correct = torch.zeros(2, device=device, dtype=torch.long)
    total = torch.zeros_like(correct)
    with torch.inference_mode():
        for images, expected in loader:
            expected = expected.to(device)
            first, second = model(images.to(device).unsqueeze(1).float() / 255)
            matches = (first.argmax(1) == expected[:, 0]) & (second.argmax(1) == expected[:, 1])
            single = expected[:, 1] == NO_SECOND_DIGIT
            correct += torch.stack(((matches & single).sum(), (matches & ~single).sum()))
            total += torch.stack((single.sum(), (~single).sum()))
    return list(zip(correct.tolist(), total.tolist()))


def evaluate(model, loader, device):
    return " | ".join(
        f"{name} {hits / size:.1%} ({hits}/{size})" if size else f"{name} n/a"
        for name, (hits, size) in zip(("1 digit", "2 digits"), accuracy_counts(model, loader, device))
    )


def save(model, optimizer, checkpoint, output, epoch):
    checkpoint.parent.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    suffix = f".{uuid4().hex}.tmp"
    pending_checkpoint = checkpoint.with_name(checkpoint.name + suffix)
    pending_output = output.with_name(output.name + suffix)
    try:
        torch.save({"model": model.state_dict(), "optimizer": optimizer.state_dict(), "epoch": epoch}, pending_checkpoint)
        model.cpu().eval()
        torch.onnx.export(
            model, torch.zeros(1, 1, HEIGHT, WIDTH), str(pending_output),
            input_names=["image"], output_names=["first", "second"], opset_version=17, dynamo=False,
        )
        pending_checkpoint.replace(checkpoint)
        pending_output.replace(output)
    finally:
        pending_checkpoint.unlink(missing_ok=True)
        pending_output.unlink(missing_ok=True)
    print(f"Saved {checkpoint} and {output}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Train a 1- or 2-digit recognizer")
    parser.add_argument("--epochs", type=int, default=6)
    parser.add_argument("--samples", type=int, default=None, help="synthetic training examples")
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--checkpoint", type=Path, default=Path("checkpoints/digits.pt"))
    parser.add_argument("--onnx", type=Path, default=Path("dist/models/digits.onnx"))
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--samples-file", type=Path, action="append", default=[])
    parser.add_argument("--eval-file", type=Path, action="append", default=[])
    args = parser.parse_args()
    count = args.samples if args.samples is not None else (6000 if args.resume else 50000)
    if args.epochs < 1 or count < 2:
        parser.error("at least one epoch and two synthetic samples are required")
    if {p.resolve() for p in args.samples_file} & {p.resolve() for p in args.eval_file}:
        parser.error("provide separate training and evaluation exports")
    if args.resume and not args.resume.is_file():
        parser.error("--resume checkpoint does not exist")

    torch.manual_seed(42)
    torch.set_num_threads(min(6, os.cpu_count() or 1))
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Training on {device}", flush=True)
    model = DigitNet().to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)
    epoch_offset = 0
    if args.resume:
        previous = torch.load(args.resume, map_location=device, weights_only=True)
        model.load_state_dict(previous["model"])
        epoch_offset = previous["epoch"]
        if not args.samples_file:
            optimizer.load_state_dict(previous["optimizer"])
        else:
            optimizer.param_groups[0]["lr"] = 0.0003

    sources = [collected_data(path) for path in args.samples_file]
    real_evaluation = [(path, DataLoader(collected_data(path), batch_size=128)) for path in args.eval_file]
    MNIST.mirrors = ["https://storage.googleapis.com/cvdf-datasets/mnist/"]
    training_mnist = MNIST(args.data, train=True, download=True)
    test_mnist = MNIST(args.data, train=False, download=True)
    synthetic = synthetic_data(training_mnist, count, 42 + epoch_offset, alternate_ones=True)
    validation = DataLoader(synthetic_data(test_mnist, 3000, 2026), batch_size=128)
    batches = DataLoader(synthetic, batch_size=128, shuffle=True)
    real_images = torch.cat([data.tensors[0] for data in sources]) if sources else None
    real_labels = torch.cat([data.tensors[1] for data in sources]) if sources else None
    loss_function = nn.CrossEntropyLoss()
    for epoch in range(epoch_offset + 1, epoch_offset + args.epochs + 1):
        model.train()
        for images, expected in batches:
            if real_images is not None:
                indices = torch.randint(len(real_images), (min(len(real_images), max(1, len(images) // 4)),))
                images = torch.cat((images, real_images[indices]))
                expected = torch.cat((expected, real_labels[indices]))
            expected = expected.to(device)
            optimizer.zero_grad()
            first, second = model(images.to(device).unsqueeze(1).float() / 255)
            loss = loss_function(first, expected[:, 0]) + loss_function(second, expected[:, 1])
            loss.backward()
            optimizer.step()
        print(f"Epoch {epoch}: {evaluate(model, validation, device)}", flush=True)
        for path, loader in real_evaluation:
            print(f"  {path}: {evaluate(model, loader, device)}", flush=True)
    save(model, optimizer, args.checkpoint, args.onnx, epoch)


if __name__ == "__main__":
    main()
