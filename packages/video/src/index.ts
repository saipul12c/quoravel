/**
 * @quoravel/video
 *
 * Video utilities that need no decoder: SMPTE timecodes, frame math,
 * even-dimension scaling, bitrate and size estimation.
 */

export interface VideoSize {
  width: number;
  height: number;
}

export interface VideoMetadata extends VideoSize {
  /** Duration in seconds. */
  duration: number;
  /** Frames per second. */
  frameRate: number;
}

export interface Timecode {
  hours: number;
  minutes: number;
  seconds: number;
  frames: number;
}

const TIMECODE_PATTERN = /^(\d{1,2}):(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Parses `HH:MM:SS` or `HH:MM:SS:FF`; returns `null` when invalid. */
export function parseTimecode(value: string): Timecode | null {
  const match = TIMECODE_PATTERN.exec(value.trim());
  if (!match) return null;
  const [, hours = '0', minutes = '0', seconds = '0', frames = '0'] = match;
  return {
    hours: Number(hours),
    minutes: Number(minutes),
    seconds: Number(seconds),
    frames: Number(frames),
  };
}

/** Formats seconds as `HH:MM:SS:FF` SMPTE timecode. */
export function formatTimecode(seconds: number, frameRate = 30): string {
  const totalFrames = Math.round(Math.max(0, seconds) * frameRate);
  const framesPerSecond = Math.max(1, Math.round(frameRate));
  const frames = totalFrames % framesPerSecond;
  const totalSeconds = Math.floor(totalFrames / frameRate);
  const parts = [
    Math.floor(totalSeconds / 3600),
    Math.floor(totalSeconds / 60) % 60,
    totalSeconds % 60,
    frames,
  ];
  return parts.map((part) => String(part).padStart(2, '0')).join(':');
}

export function timecodeToSeconds(timecode: Timecode, frameRate = 30): number {
  return timecode.hours * 3600 + timecode.minutes * 60 + timecode.seconds + timecode.frames / frameRate;
}

/** Scales into `target` keeping the aspect ratio and even dimensions. */
export function fitVideoSize(input: VideoSize, target: VideoSize): VideoSize {
  const scale = Math.min(target.width / input.width, target.height / input.height);
  const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);
  return { width: even(input.width * scale), height: even(input.height * scale) };
}

/** Average bitrate in kilobits per second for a file of `sizeBytes`. */
export function videoBitrateKbps(sizeBytes: number, durationSeconds: number): number {
  if (durationSeconds <= 0) return 0;
  return Math.round((sizeBytes * 8) / durationSeconds / 1000);
}

/** Estimated file size for a target bitrate. */
export function estimateVideoBytes(durationSeconds: number, bitrateKbps: number): number {
  return Math.round((bitrateKbps * 1000 * durationSeconds) / 8);
}

export function isPlayableType(mimeType: string): boolean {
  return mimeType.startsWith('video/') || mimeType === 'application/x-mpegURL';
}
