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
import subprocess
import sys
import time
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parents[1]
if str(ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(ENGINE_ROOT))

from quoravel_model import Tensor, TensorValue  # noqa: E402
from quoravel_model.attention import _attention, _fused_qkv_projection  # noqa: E402
from quoravel_model.nn import Linear  # noqa: E402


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



def independent_attention(
    query: TensorValue,
    key: TensorValue,
    value: TensorValue,
    *,
    batch_size: int,
    sequence_length: int,
    num_heads: int,
) -> TensorValue:
    """Run the same attention kernel independently for each batch item."""
    model_dim = query.data.shape[1]
    outputs = []
    for batch in range(batch_size):
        start = batch * sequence_length * model_dim
        end = start + sequence_length * model_dim
        sample_query = TensorValue(
            Tensor.from_data(query.data.data[start:end], (sequence_length, model_dim))
        )
        sample_key = TensorValue(
            Tensor.from_data(key.data.data[start:end], (sequence_length, model_dim))
        )
        sample_value = TensorValue(
            Tensor.from_data(value.data.data[start:end], (sequence_length, model_dim))
        )
        outputs.append(
            _attention(
                sample_query,
                sample_key,
                sample_value,
                batch_size=1,
                sequence_length=sequence_length,
                num_heads=num_heads,
                attention_mask=None,
            )
        )
    return TensorValue(
        Tensor.from_data(
            (item for output in outputs for item in output.data.data),
            (batch_size * sequence_length, model_dim),
        )
    )


def outputs_match(left, right, *, tolerance: float = 1e-12) -> bool:
    """Compare one tensor or a sequence of tensors element by element."""
    if len(left) != len(right):
        return False
    return all(
        abs(a - b) <= tolerance
        for left_item, right_item in zip(left, right, strict=True)
        for a, b in zip(left_item, right_item, strict=True)
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--sequence-length", type=int, default=32)
    parser.add_argument("--model-dim", type=int, default=32)
    parser.add_argument("--num-heads", type=int, default=4)
    parser.add_argument("--warmup", type=int, default=1)
    parser.add_argument("--iterations", type=int, default=5)
    parser.add_argument("--output", type=Path, help="write the JSON report to this path")
    parser.add_argument(
        "--matrix", action="store_true",
        help="run a deterministic small/medium/long-sequence configuration matrix",
    )
    args = parser.parse_args()
    if min(
        args.batch_size, args.sequence_length, args.model_dim, args.num_heads, args.iterations
    ) < 1:
        parser.error("dimensions and iterations must be positive")
    if args.warmup < 0:
        parser.error("--warmup must be non-negative")
    if args.model_dim % args.num_heads:
        parser.error("--model-dim must be divisible by --num-heads")

    if args.matrix:
        configurations = (
            {"batch_size": 1, "sequence_length": 16, "model_dim": 16, "num_heads": 4},
            {"batch_size": 2, "sequence_length": 32, "model_dim": 32, "num_heads": 4},
            {"batch_size": 4, "sequence_length": 64, "model_dim": 64, "num_heads": 4},
        )
        cases = []
        for configuration in configurations:
            command = [
                sys.executable, str(Path(__file__).resolve()),
                "--warmup", str(args.warmup),
                "--iterations", str(args.iterations),
            ]
            for name, value in configuration.items():
                command.extend(["--" + name.replace("_", "-"), str(value)])
            completed = subprocess.run(
                command, check=True, capture_output=True, text=True
            )
            cases.append(json.loads(completed.stdout))
        report = {
            "schema_version": 1,
            "matrix": True,
            "environment": {
                "python": platform.python_version(),
                "platform": platform.platform(),
            },
            "cases": cases,
            "notes": [
                "Each case validates numerical equivalence before timing.",
                "Cases cover small, medium, and longer sequences with increasing "
                "batch/model dimensions.",
                "Times are local Python reference-kernel microbenchmarks, "
                "not production throughput.",
            ],
        }
        rendered = json.dumps(report, indent=2, sort_keys=True)
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(rendered + "\n", encoding="utf-8")
        print(rendered)
        return 0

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
    if not outputs_match((compact_output,), (dense_output,)):
        raise RuntimeError("compact attention output differs from dense reference")

    independent = lambda: independent_attention(  # noqa: E731
        query, key, value,
        batch_size=args.batch_size,
        sequence_length=args.sequence_length,
        num_heads=args.num_heads,
    )
    independent_output = independent().data.data
    if not outputs_match((compact_output,), (independent_output,)):
        raise RuntimeError("batched attention differs from independent sequence execution")

    qkv_input = TensorValue(values)
    fused_layers = (
        Linear(args.model_dim, args.model_dim, seed=101),
        Linear(args.model_dim, args.model_dim, seed=102),
        Linear(args.model_dim, args.model_dim, seed=103),
    )
    reference_layers = (
        Linear(args.model_dim, args.model_dim, seed=101),
        Linear(args.model_dim, args.model_dim, seed=102),
        Linear(args.model_dim, args.model_dim, seed=103),
    )
    fused_qkv = lambda: _fused_qkv_projection(qkv_input, *fused_layers)  # noqa: E731
    reference_qkv = lambda: tuple(  # noqa: E731
        layer(qkv_input) for layer in reference_layers
    )
    fused_outputs = tuple(output.data.data for output in fused_qkv())
    reference_outputs = tuple(output.data.data for output in reference_qkv())
    if not outputs_match(fused_outputs, reference_outputs):
        raise RuntimeError("fused Q/K/V projection differs from independent Linear layers")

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
            "batched_matches_independent_sequences": True,
            "fused_qkv_matches_three_linear_layers": True,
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
            "batched_attention_execution": measure(
                compact, args.warmup, args.iterations
            ),
            "independent_sequence_attention_execution": measure(
                independent, args.warmup, args.iterations
            ),
            "fused_qkv_projection": measure(
                fused_qkv, args.warmup, args.iterations
            ),
            "three_independent_linear_projections": measure(
                reference_qkv, args.warmup, args.iterations
            ),
        },
        "notes": [
            "Fused Q/K/V timing includes allocation and splitting of the combined output tensor.",
            "Independent attention timing includes per-sequence input slicing and tensor setup.",
            "Timings are local Python reference-kernel microbenchmarks, "
            "not GPU or production throughput.",
            "Compare reports only when dimensions and execution environment match.",
        ],
    }
    rendered = json.dumps(report, indent=2, sort_keys=True)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
