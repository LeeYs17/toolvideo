import { describe, expect, it } from 'vitest';
import { buildFfmpegCommand, validateFilterGraph } from '../src/ffmpeg-builder';

describe('ffmpeg command builder', () => {
  it('builds a safe ffmpeg argument array', () => {
    const command = buildFfmpegCommand({
      inputPath: '/tmp/input.mp4',
      outputPath: '/tmp/out/output.mp4',
      filterGraph: 'scale=1280:720',
      fps: 30,
      crf: 23,
    });

    expect(command).toEqual([
      'ffmpeg',
      '-y',
      '-i',
      '/tmp/input.mp4',
      '-vf',
      'scale=1280:720',
      '-r',
      '30',
      '-crf',
      '23',
      '/tmp/out/output.mp4',
    ]);
  });

  it('rejects invalid filter graph values', () => {
    expect(() => buildFfmpegCommand({ inputPath: '/tmp/input.mp4', outputPath: '/tmp/out/output.mp4', filterGraph: '' })).toThrow();
    expect(validateFilterGraph('scale=1280:720')).toBe(true);
    expect(validateFilterGraph('scale=1280:720; rm -rf /')).toBe(false);
  });
});
