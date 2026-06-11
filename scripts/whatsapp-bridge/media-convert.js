// Audio conversion helpers for the WhatsApp bridge.
//
// SECURITY: ffmpeg must be invoked with the input/output paths as discrete
// argv entries via execFileSync — never interpolated into a shell command
// string. The prior `execSync(`ffmpeg -y -i ${JSON.stringify(filePath)} ...`)`
// form ran through a shell, and double quotes do NOT neutralize shell
// metacharacters: a media path containing $(...) or backticks could execute
// arbitrary commands on the bridge host. Keeping the argv builder pure and
// separate lets us regression-test that the paths stay standalone arguments.

// Build the ffmpeg argument vector for "transcode <input> to mono 48kHz
// ogg/opus at <output>". Paths are returned as their own array entries so the
// caller can hand them to execFileSync without a shell.
export function buildOpusFfmpegArgs(inputPath, outputPath) {
  return ['-y', '-i', inputPath, '-ar', '48000', '-ac', '1', '-c:a', 'libopus', outputPath];
}
