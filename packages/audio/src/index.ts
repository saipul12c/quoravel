/**
 * @quoravel/audio
 *
 * Audio helpers for sample math and WAV containers: gain conversion,
 * peak normalization, mixing and a minimal 16-bit PCM WAV encoder.
 */

export interface AudioBufferInfo {
  sampleRate: number;
  channels: number;
  /** Duration in seconds. */
  duration: number;
}

export function decibelsToGain(decibels: number): number {
  return 10 ** (decibels / 20);
}

export function gainToDecibels(gain: number): number {
  if (gain <= 0) return Number.NEGATIVE_INFINITY;
  return 20 * Math.log10(gain);
}

/** Highest absolute sample value, useful as a clipping check. */
export function peak(samples: Float32Array): number {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  return max;
}

/** Scales samples so the loudest peak reaches 1. */
export function normalize(samples: Float32Array): Float32Array {
  const max = peak(samples);
  if (max === 0) return samples.slice();
  const output = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    output[index] = (samples[index] ?? 0) / max;
  }
  return output;
}

/** Crossfades two signals; `balance` 0 keeps `a`, 1 keeps `b`. */
export function mix(a: Float32Array, b: Float32Array, balance = 0.5): Float32Array {
  const clamped = Math.min(1, Math.max(0, balance));
  const length = Math.max(a.length, b.length);
  const output = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    output[index] = (a[index] ?? 0) * (1 - clamped) + (b[index] ?? 0) * clamped;
  }
  return output;
}

export function durationOf(samples: Float32Array, sampleRate: number, channels = 1): number {
  if (sampleRate <= 0 || channels <= 0) return 0;
  return samples.length / sampleRate / channels;
}

export function describeAudio(samples: Float32Array, sampleRate: number, channels = 1): AudioBufferInfo {
  return { sampleRate, channels, duration: durationOf(samples, sampleRate, channels) };
}

/** Encodes float samples as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number, channels = 1): Uint8Array {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (const sample of samples) {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += bytesPerSample;
  }
  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}
