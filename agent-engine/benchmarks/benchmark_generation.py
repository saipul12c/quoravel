"""Reproducible microbenchmarks for native autoregressive inference.

Run from the agent-engine directory:
    python benchmarks/benchmark_generation.py --warmup 2 --iterations 7

The benchmark validates output equivalence before timing. It deliberately has no
performance pass/fail threshold because pure-Python CPU timings vary by host.
"""
from __future__ import annotations

import argparse
import json
import math
import platform
import statistics
import sys
import time
from collections.abc import Callable
from pathlib import Path

# Allow direct execution without requiring an editable package installation.
ENGINE_ROOT = Path(__file__).resolve().parents[1]
if str(ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(ENGINE_ROOT))

from quoravel_model import (  # noqa: E402
    TransformerLanguageModel,
    generate,
    generate_batch,
)


def full_prefix_generate(
    model: TransformerLanguageModel,
    prompt: list[int],
    max_new_tokens: int,
) -> list[int]:
    """Greedy reference decoder that recomputes the complete retained prefix."""
    output = list(prompt)
    for _ in range(max_new_tokens):
        context = output[-model.max_length :]
        logits = model([context]).data.data
        offset = (len(context) - 1) * model.vocab_size
        scores = logits[offset : offset + model.vocab_size]
        next_token = max(range(len(scores)), key=lambda index: (scores[index], -index))
        output.append(next_token)
    return output


def percentile(values: list[float], fraction: float) -> float:
    """Return the nearest-rank percentile for a non-empty sample."""
    ordered = sorted(values)
    return ordered[max(0, math.ceil(fraction * len(ordered)) - 1)]


def measure(
    operation: Callable[[], object],
    *,
    warmup: int,
    iterations: int,
    generated_tokens: int,
) -> dict[str, float | int]:
    """Warm up, measure repeated executions, and report robust summary values."""
    for _ in range(warmup):
        operation()

    durations = []
    for _ in range(iterations):
        started = time.perf_counter()
        operation()
        durations.append(time.perf_counter() - started)

    median = statistics.median(durations)
    return {
        "iterations": iterations,
        "generated_tokens_per_iteration": generated_tokens,
        "median_seconds": median,
        "min_seconds": min(durations),
        "p90_seconds": percentile(durations, 0.90),
        "median_tokens_per_second": generated_tokens / median if median else 0.0,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warmup", type=int, default=1, help="untimed warmup runs")
    parser.add_argument("--iterations", type=int, default=5, help="timed repetitions")
    parser.add_argument("--prompt-length", type=int, default=12)
    parser.add_argument("--new-tokens", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--seed", type=int, default=23)
    parser.add_argument("--output", type=Path, help="also write the JSON report to this path")
    args = parser.parse_args()
    if args.warmup < 0:
        parser.error("--warmup must be non-negative")
    if args.iterations < 1:
        parser.error("--iterations must be positive")
    if args.prompt_length < 1:
        parser.error("--prompt-length must be positive")
    if args.new_tokens < 1:
        parser.error("--new-tokens must be positive")
    if args.batch_size < 1:
        parser.error("--batch-size must be positive")
    return args


def main() -> int:
    args = parse_args()
    model = TransformerLanguageModel(
        vocab_size=64,
        model_dim=16,
        num_heads=4,
        num_layers=2,
        feed_forward_dim=32,
        max_length=max(8, args.prompt_length),
        seed=args.seed,
    )
    prompt = [1 + (index % (model.vocab_size - 1)) for index in range(args.prompt_length)]
    prompts = [
        [1 + ((request_index + token_index) % (model.vocab_size - 1))
         for token_index in range(1 + request_index % args.prompt_length)]
        for request_index in range(args.batch_size)
    ]

    cached = lambda: generate(  # noqa: E731
        model, prompt, max_new_tokens=args.new_tokens, do_sample=False
    )
    uncached = lambda: full_prefix_generate(  # noqa: E731
        model, prompt, args.new_tokens
    )
    serial_batch = lambda: [  # noqa: E731
        generate(
            model,
            item,
            max_new_tokens=args.new_tokens,
            do_sample=False,
            seed=args.seed + index,
        )
        for index, item in enumerate(prompts)
    ]
    continuous_batch = lambda: generate_batch(  # noqa: E731
        model,
        prompts,
        max_new_tokens=args.new_tokens,
        do_sample=False,
        seed=args.seed,
    )

    cached_output = cached()
    uncached_output = uncached()
    if cached_output != uncached_output:
        raise RuntimeError("cached and full-prefix decoding produced different token IDs")

    serial_output = serial_batch()
    continuous_output = continuous_batch()
    if serial_output != continuous_output:
        raise RuntimeError("serial and continuous-batch decoding produced different token IDs")

    report = {
        "schema_version": 1,
        "environment": {
            "python": platform.python_version(),
            "implementation": platform.python_implementation(),
            "platform": platform.platform(),
        },
        "configuration": {
            "seed": args.seed,
            "model": {
                "vocab_size": model.vocab_size,
                "model_dim": model.model_dim,
                "num_heads": model.num_heads,
                "num_layers": model.num_layers,
                "feed_forward_dim": model.feed_forward_dim,
                "max_length": model.max_length,
            },
            "prompt_length": len(prompt),
            "new_tokens": args.new_tokens,
            "batch_size": args.batch_size,
            "warmup": args.warmup,
        },
        "correctness": {
            "cached_matches_full_prefix": True,
            "continuous_batch_matches_serial": True,
        },
        "benchmarks": {
            "single_request_kv_cache": measure(
                cached,
                warmup=args.warmup,
                iterations=args.iterations,
                generated_tokens=args.new_tokens,
            ),
            "single_request_full_prefix_reference": measure(
                uncached,
                warmup=args.warmup,
                iterations=args.iterations,
                generated_tokens=args.new_tokens,
            ),
            "multiple_requests_serial": measure(
                serial_batch,
                warmup=args.warmup,
                iterations=args.iterations,
                generated_tokens=args.batch_size * args.new_tokens,
            ),
            "multiple_requests_continuous_scheduler": measure(
                continuous_batch,
                warmup=args.warmup,
                iterations=args.iterations,
                generated_tokens=args.batch_size * args.new_tokens,
            ),
        },
        "notes": [
            "Times are local microbenchmarks, not production serving throughput.",
            "The continuous scheduler currently executes the reference model per sequence.",
            "Compare reports only when model configuration and execution environment match.",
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
