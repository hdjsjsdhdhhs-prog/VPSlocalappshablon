// Guards for the restore rehearsal (infra/scripts/restore-test.sh). The script runs only on the VPS, so here it is read as text:
// the expected size of the migration ledger must come from the release manifest, never from a number written into the script
// (a literal turned the rehearsal into a false failure as soon as migration 23 was applied).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeLines } from './ci-compose';
import { REPO_ROOT } from './edge-functions';

const SCRIPT = readFileSync(join(REPO_ROOT, 'infra/scripts/restore-test.sh'), 'utf8').replaceAll('\r', '');
const code = codeLines(SCRIPT).join('\n');

describe('restore-test.sh migration ledger check', () => {
  it('compares the ledger with a value computed from the newest release manifest', () => {
    expect(code).toContain('releases/*/migrations.sha256');
    expect(code).toMatch(/want=\$\(wc -l < "\$MANIFEST"/);
    expect(code).toMatch(/\[ "\$n" = "\$want" \]/);
  });

  it('does not compare the ledger row count with a literal number', () => {
    expect(code).not.toMatch(/"\$n" = "?\d+"?/);
    expect(code).not.toMatch(/\$n\/\d+/);
  });

  it('fails (does not pass silently) when no manifest is found', () => {
    expect(code).toMatch(/no release manifest to compare the migration ledger with/);
  });

  it('does not state a fixed migration count in the header comment', () => {
    const header = SCRIPT.split('\n').filter((l) => l.startsWith('#')).join('\n');
    expect(header).not.toMatch(/\b\d+ migrations\b/);
  });
});
