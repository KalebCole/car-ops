import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\u0000')
  .filter(Boolean);

const offenders = [];

for (const file of tracked) {
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  if (!content.includes('\u2014')) continue;

  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].includes('\u2014')) {
      offenders.push(`${file}:${index + 1}`);
    }
  }
}

if (offenders.length > 0) {
  console.error('Found Unicode em dash in tracked files:');
  for (const offender of offenders) {
    console.error(`  ${offender}`);
  }
  process.exit(1);
}

console.log('No Unicode em dash found.');
