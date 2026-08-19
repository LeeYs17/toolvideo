export interface FfmpegCommandInput {
  inputPath: string;
  outputPath: string;
  filterGraph: string;
  fps?: number;
  crf?: number;
}

export function buildFfmpegCommand({ inputPath, outputPath, filterGraph, fps = 30, crf = 23 }: FfmpegCommandInput): string[] {
  if (!inputPath.trim()) {
    throw new Error('inputPath is required');
  }
  if (!outputPath.trim()) {
    throw new Error('outputPath is required');
  }
  if (!filterGraph.trim()) {
    throw new Error('filterGraph is required');
  }
  if (fps <= 0 || fps > 240) {
    throw new Error('fps must be between 1 and 240');
  }
  if (crf <= 0 || crf > 40) {
    throw new Error('crf must be between 1 and 40');
  }

  return [
    'ffmpeg',
    '-y',
    '-i',
    inputPath,
    '-vf',
    filterGraph,
    '-r',
    String(fps),
    '-crf',
    String(crf),
    outputPath,
  ];
}

export function validateFilterGraph(filterGraph: string): boolean {
  return filterGraph.length > 0 && !filterGraph.includes('&&') && !filterGraph.includes(';');
}
