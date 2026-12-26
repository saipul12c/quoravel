"""Microbenchmark compact causal-attention storage and fused batched execution.

Run from the agent-engine directory:
    python benchmarks/benchmark_attention.py --warmup 1 --iterations 5

The dense reference mirrors the pre-optimization forward path. No absolute
timing threshold is used because pure-Python CPU timings vary by host.
"""
from __future__ import annotations

import argparse
import json
import math
import platform
import statistics
import sys
import time
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parents[1]
if str(ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(ENGINE_ROOT))

from quoravel_model import Tensor, TensorValue  # noqa: E402
from quoravel_model.attention import _attention  # noqa: E402


def dense_reference(
    query: TensorValue,
    key: TensorValue,
    value: TensorValue,
    *,
    batch_size: int,
    sequence_length: int,
    num_heads: int,
) -> TensorValue:
    """Pre-optimization dense probability-buffer implementation."""
    rows, model_dim = query.data.shape
    head_dim = model_dim // num_heads
    probabilities = [0.0] * (batch_size * num_heads * sequence_length * sequence_length)
    output = [0.0] * (rows * model_dim)
    scale = 1.0 / math.sqrt(head_dim)

    def index(batch: int, head: int, target: int, source: int) -> int:
        return (((batch * num_heads + head) * sequence_length + target)
                * sequence_length + source)

    for batch in range(batch_size):
        for head in range(num_heads):
            offset = head * head_dim
            for target in range(sequence_length):
                target_row = batch * sequence_length + target
                scores = []
                for source in range(target + 1):
                    source_row = batch * sequence_length + source
                    score = sum(
                        query.data.data[target_row * model_dim + offset + dim]
                        * key.data.data[source_row * model_dim + offset + dim]
                        for dim in range(head_dim)
                    ) * scale
                    scores.append((source, score))
                maximum = max(score for _, score in scores)
                exponentials = [(source, math.exp(score - maximum)) for source, score in scores]
                denominator = sum(item for _, item in exponentials)
                for source, exponential in exponentials:
                    probability = exponential / denominator
                    probabilities[index(batch, head, target, source)] = probability
                    source_row = batch * sequence_length + source
                    for dim in range(head_dim):
                        output[target_row * model_dim + offset + dim] += (
                            probability * value.data.data[source_row * model_dim + offset + dim]
                        )
    return TensorValue(Tensor.from_data(output, (rows, model_dim)))


def measure(operation, warmup: int, iterations: int) -> dict[str, float]:
    for _ in range(warmup):
        operation()
    durations = []
    for _ in range(iterations):
        started = time.perf_counter()
        operation()
        durations.append(time.perf_counter() - started)
    return {
        "median_seconds": statistics.median(durations),
        "min_seconds": min(durations),
        "max_seconds": max(durations),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--sequence-length", type=int, default=32)
    parser.add_argument("--model-dim", type=int, default=32)
    parser.add_argument("--num-heads", type=int, default=4)
    parser.add_argument("--warmup", type=int, default=1)
    parser.add_argument("--iterations", type=int, default=5)
    args = parser.parse_args()
    if min(
        args.batch_size, args.sequence_length, args.model_dim, args.num_heads, args.iterations
    ) < 1:
        parser.error("dimensions and iterations must be positive")
    if args.warmup < 0:
        parser.error("--warmup must be non-negative")
    if args.model_dim % args.num_heads:
        parser.error("--model-dim must be divisible by --num-heads")

    rows = args.batch_size * args.sequence_length
    values = Tensor.from_data(
        (((index * 17) % 101 - 50) / 50 for index in range(rows * args.model_dim)),
        (rows, args.model_dim),
    )
    query = TensorValue(values)
    key = TensorValue(Tensor.from_data(
        (((index * 29) % 97 - 48) / 48 for index in range(rows * args.model_dim)),
        (rows, args.model_dim),
    ))
    value = TensorValue(Tensor.from_data(
        (((index * 31) % 89 - 44) / 44 for index in range(rows * args.model_dim)),
        (rows, args.model_dim),
    ))

    compact = lambda: _attention(  # noqa: E731
        query, key, value,
        batch_size=args.batch_size,
        sequence_length=args.sequence_length,
        num_heads=args.num_heads,
        attention_mask=None,
    )
    dense = lambda: dense_reference(  # noqa: E731
        query, key, value,
        batch_size=args.batch_size,
        sequence_length=args.sequence_length,
        num_heads=args.num_heads,
    )
    compact_output = compact().data.data
    dense_output = dense().data.data
    if any(
        abs(left - right) > 1e-12
        for left, right in zip(compact_output, dense_output, strict=True)
    ):
        raise RuntimeError("compact attention output differs from dense reference")

    dense_probability_values = (
        args.batch_size * args.num_heads * args.sequence_length * args.sequence_length
    )
    compact_probability_values = (
        args.batch_size * args.num_heads * args.sequence_length * (args.sequence_length + 1) // 2
    )
    report = {
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
        },
        "configuration": vars(args),
        "correctness": {
            "compact_matches_dense": True,
            "batched_mask_paths": "validated by unit tests",
        },
        "probability_buffer": {
            "dense_values": dense_probability_values,
            "compact_values": compact_probability_values,
            "value_reduction_percent": (
                100.0 * (1.0 - compact_probability_values / dense_probability_values)
            ),
        },
        "benchmarks": {
            "dense_reference_forward": measure(dense, args.warmup, args.iterations),
            "compact_causal_forward": measure(compact, args.warmup, args.iterations),
        },
    }
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
