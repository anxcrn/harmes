import test from 'node:test';
import assert from 'node:assert/strict';

import { buildOpusFfmpegArgs } from './media-convert.js';

test('buildOpusFfmpegArgs returns a discrete argv array with the paths as standalone entries', () => {
  const args = buildOpusFfmpegArgs('/tmp/in.mp3', '/tmp/out.ogg');
  assert.deepEqual(args, [
    '-y', '-i', '/tmp/in.mp3', '-ar', '48000', '-ac', '1', '-c:a', 'libopus', '/tmp/out.ogg',
  ]);
});

test('a media path with shell metacharacters stays a single literal argv entry', () => {
  // The historical bug interpolated paths into an execSync shell string:
  // `ffmpeg -y -i ${JSON.stringify(filePath)} ...`. A path such as the one
  // below would have let $(...) execute on the bridge host. With execFileSync
  // + an argv array, the whole string is passed to ffmpeg as one literal
  // argument and is never seen by a shell.
  const malicious = '/tmp/$(touch /tmp/pwned).mp3';
  const args = buildOpusFfmpegArgs(malicious, '/tmp/out.ogg');

  // The dangerous path appears exactly once, intact, right after '-i', and is
  // never concatenated with the ffmpeg binary or other flags.
  const inputIdx = args.indexOf('-i');
  assert.equal(args[inputIdx + 1], malicious);
  assert.ok(!args.some((a) => a.includes('ffmpeg ')));
  assert.equal(args.filter((a) => a === malicious).length, 1);
});
