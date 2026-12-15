import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  assertIntegrityManifestValid,
  assertMigrationIntegrity,
  canonicalMigrationBytes,
  canonicalSha256,
  DEFAULT_MIGRATIONS_DIR,
} from './migration-integrity.ts';
import { MIGRATION_INTEGRITY_MANIFEST, type MigrationIntegrityEntry } from './migration-integrity-manifest.ts';
import { APPLIED_BASELINE_MIGRATION_FILES, MIGRATION_STAGES, REVIEWED_MIGRATION_FILES } from './migration-plan.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const BASE_FILE = APPLIED_BASELINE_MIGRATION_FILES[0];
const A_FILE = MIGRATION_STAGES[0].files[0];
const B_FILE = MIGRATION_STAGES[1].files[3];

// Temporary copies only: the real supabase/migrations is read, never written.
const tmpRoot = mkdtempSync(join(tmpdir(), 'migration-integrity-'));
afterAll(() => rmSync(tmpRoot, { recursive: true, force: true }));
let n = 0;
type Eol = 'as-is' | 'lf' | 'crlf';
/** Copy the real (reviewed) migrations into a fresh directory, optionally with all line endings forced to LF or CRLF. */
function copyMigrations(eol: Eol = 'as-is'): string {
  const dir = join(tmpRoot, `m${n++}`);
  mkdirSync(dir);
  for (const file of REVIEWED_MIGRATION_FILES) {
    const raw = readFileSync(join(DEFAULT_MIGRATIONS_DIR, file));
    const lf = canonicalMigrationBytes(raw, file);
    const bytes = eol === 'as-is' ? raw : eol === 'lf' ? lf : Buffer.from(lf.toString('utf8').replace(/\n/g, '\r\n'), 'utf8');
    writeFileSync(join(dir, file), bytes);
  }
  return dir;
}
const editText = (dir: string, file: string, change: (s: string) => string) => {
  const before = readFileSync(join(dir, file), 'utf8');
  const after = change(before);
  expect(after, 'the edit must actually change the file').not.toBe(before);
  writeFileSync(join(dir, file), after);
};
const editBytes = (dir: string, file: string, change: (b: Buffer) => Buffer) =>
  writeFileSync(join(dir, file), change(readFileSync(join(dir, file))));
const check = (dir: string, manifest?: readonly MigrationIntegrityEntry[]) => () => assertMigrationIntegrity({ migrationsDir: dir, manifest });
const differs = (file: string) => new RegExp(`content differs from the approved SHA-256 in 1 file\\(s\\):\\n  ${file}: approved [0-9a-f]{64}, actual [0-9a-f]{64}$`);

describe('integrity manifest', () => {
  it('has exactly one well-formed SHA-256 per reviewed migration, in the gate manifest order (11 + 5 + 4 + 1 + 1 + 1 + 1 + 1 = 25)', () => {
    expect(MIGRATION_INTEGRITY_MANIFEST).toHaveLength(25);
    expect(MIGRATION_INTEGRITY_MANIFEST.map((e) => e.file)).toEqual([...REVIEWED_MIGRATION_FILES]);
    expect(REVIEWED_MIGRATION_FILES).toEqual([...APPLIED_BASELINE_MIGRATION_FILES, ...MIGRATION_STAGES.flatMap((s) => s.files)]);
    for (const { file, sha256 } of MIGRATION_INTEGRITY_MANIFEST) expect(sha256, file).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(MIGRATION_INTEGRITY_MANIFEST.map((e) => e.sha256)).size).toBe(25);
    expect(() => assertIntegrityManifestValid()).not.toThrow();
  });

  it('is static data: the manifest module reads no files and computes no hashes', () => {
    const source = readFileSync(join(REPO, 'scripts', 'lib', 'migration-integrity-manifest.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/createHash|readFile|readdir|require\(|process\./);
    for (const { sha256 } of MIGRATION_INTEGRITY_MANIFEST) expect(source).toContain(`'${sha256}'`);
  });

  it('rejects a missing entry, an unknown or duplicate entry and a wrong order', () => {
    const m = [...MIGRATION_INTEGRITY_MANIFEST];
    expect(() => assertIntegrityManifestValid(m.filter((e) => e.file !== A_FILE))).toThrow(
      new RegExp(`reviewed migration ${A_FILE} has no approved SHA-256`),
    );
    expect(() => assertIntegrityManifestValid([...m, { file: '20261103090000_new.sql', sha256: 'a'.repeat(64) }])).toThrow(
      /20261103090000_new\.sql is not a reviewed migration/,
    );
    expect(() => assertIntegrityManifestValid([...m, m[0]!])).toThrow(new RegExp(`lists ${BASE_FILE} twice`));
    expect(() => assertIntegrityManifestValid([m[1]!, m[0]!, ...m.slice(2)])).toThrow(/order differs/);
    expect(() => assertIntegrityManifestValid([...m, null as unknown as MigrationIntegrityEntry])).toThrow(/entry 25 is malformed/);
  });

  it('rejects malformed hash values', () => {
    const bad = ['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), `sha256:${'a'.repeat(57)}`, '', ` ${'a'.repeat(63)}`];
    for (const value of bad) {
      const m = MIGRATION_INTEGRITY_MANIFEST.map((e) => (e.file === B_FILE ? { ...e, sha256: value } : e));
      expect(() => assertIntegrityManifestValid(m), JSON.stringify(value)).toThrow(new RegExp(`hash of ${B_FILE} is not a SHA-256`));
      expect(check(copyMigrations(), m), JSON.stringify(value)).toThrow(/is not a SHA-256/);
    }
  });
});

describe('canonical content', () => {
  it('CRLF and LF give the same hash, equal to SHA-256 of the LF bytes', () => {
    const lf = 'create table t (\n  id int\n);\n-- comment\n';
    const crlf = lf.replace(/\n/g, '\r\n');
    const mixed = 'create table t (\r\n  id int\n);\r\n-- comment\n';
    expect(canonicalSha256(Buffer.from(crlf))).toBe(sha(lf));
    expect(canonicalSha256(Buffer.from(mixed))).toBe(sha(lf));
    expect(canonicalSha256(Buffer.from(lf))).toBe(sha(lf));
    expect(canonicalMigrationBytes(Buffer.from('a\r\n\r\nb')).toString()).toBe('a\n\nb');
  });

  it('changes nothing but CRLF: BOM, whitespace, blank lines and non-ASCII text are hashed as they are', () => {
    for (const s of ['\uFEFFselect 1;\n', 'select 1;  \n', 'select\t1;\n', 'select 1;\n\n', 'select 1;', '-- комментарий ✓\n', '']) {
      expect(canonicalMigrationBytes(Buffer.from(s, 'utf8')).toString('utf8'), JSON.stringify(s)).toBe(s);
    }
    expect(canonicalSha256(Buffer.from('\uFEFFselect 1;\n'))).not.toBe(canonicalSha256(Buffer.from('select 1;\n')));
    expect(canonicalSha256(Buffer.from('select 1;\n'))).not.toBe(canonicalSha256(Buffer.from('select 1;')));
  });

  it('rejects invalid UTF-8', () => {
    const cases = [
      Buffer.from([0x73, 0xc3, 0x28, 0x0a]), // invalid continuation byte
      Buffer.from([0x73, 0xff, 0x0a]), // byte never valid in UTF-8
      Buffer.from([0x73, 0xe2, 0x82]), // truncated multi-byte sequence at EOF
      Buffer.from([0xc0, 0xaf]), // overlong encoding
      Buffer.from([0xed, 0xa0, 0x80]), // UTF-16 surrogate
    ];
    for (const bytes of cases) expect(() => canonicalSha256(bytes, 'x.sql'), bytes.toString('hex')).toThrow(/x\.sql is not valid UTF-8/);
  });

  it('rejects a bare CR', () => {
    for (const s of ['a\rb\n', 'a\r', 'a\r\r\nb', '\r', 'a\n\rb']) {
      expect(() => canonicalSha256(Buffer.from(s), 'x.sql'), JSON.stringify(s)).toThrow(/x\.sql has a bare CR/);
    }
  });
});

describe('assertMigrationIntegrity: accepted', () => {
  it('the 22 real migrations of this branch match their approved SHA-256', () => {
    const verified = assertMigrationIntegrity();
    expect(verified).toEqual(MIGRATION_INTEGRITY_MANIFEST.map(({ file, sha256 }) => ({ file, sha256 })));
  });

  it('the same content checked out on Linux (LF) and on Windows (CRLF) passes with identical hashes', () => {
    const linux = assertMigrationIntegrity({ migrationsDir: copyMigrations('lf') });
    const windows = assertMigrationIntegrity({ migrationsDir: copyMigrations('crlf') });
    expect(windows).toEqual(linux);
    expect(linux).toEqual(assertMigrationIntegrity());
  });

  it('the default directory is this repository, independent of process.cwd()', () => {
    expect(DEFAULT_MIGRATIONS_DIR).toBe(join(REPO, 'supabase', 'migrations'));
  });
});

describe('assertMigrationIntegrity: rejected', () => {
  it('one changed SQL character', () => {
    for (const file of [BASE_FILE, A_FILE, B_FILE]) {
      const dir = copyMigrations();
      editText(dir, file, (s) => {
        const i = s.lastIndexOf(';');
        return `${s.slice(0, i)}:${s.slice(i + 1)}`;
      });
      expect(check(dir), file).toThrow(differs(file));
    }
    const dir = copyMigrations();
    editText(dir, A_FILE, (s) => s.replace(/[a-z]/, (c) => c.toUpperCase()));
    expect(check(dir)).toThrow(differs(A_FILE));
  });

  it('an added SQL comment', () => {
    const dir = copyMigrations();
    editText(dir, B_FILE, (s) => `-- harmless looking note\n${s}`);
    expect(check(dir)).toThrow(differs(B_FILE));
    const inline = copyMigrations();
    editText(inline, BASE_FILE, (s) => s.replace(';', '; /* x */'));
    expect(check(inline)).toThrow(differs(BASE_FILE));
  });

  it('changed whitespace inside the content, a BOM, a trailing blank line', () => {
    const edits: ((s: string) => string)[] = [
      (s) => s.replace(' ', '  '),
      (s) => s.replace(' ', '\t'),
      (s) => s.replace('\n', ' \n'),
      (s) => `${s}\n`,
      (s) => s.replace(/\r?\n$/, ''),
      (s) => `\uFEFF${s}`,
    ];
    for (const [i, edit] of edits.entries()) {
      // LF copy: the edits assume LF text, so the result does not depend on the checkout's autocrlf setting.
      const dir = copyMigrations('lf');
      editText(dir, A_FILE, edit);
      expect(check(dir), `edit ${i}`).toThrow(differs(A_FILE));
    }
  });

  it('a deleted file', () => {
    const dir = copyMigrations();
    unlinkSync(join(dir, A_FILE));
    expect(check(dir)).toThrow(new RegExp(`reviewed migration ${A_FILE} is missing in supabase/migrations`));
  });

  it('an unknown SQL file (also with a valid hash elsewhere) and any other extra entry', () => {
    const dir = copyMigrations();
    writeFileSync(join(dir, '20261103090000_extra.sql'), 'select 1;\n');
    expect(check(dir)).toThrow(/20261103090000_extra\.sql is not a reviewed migration file/);
    const old = copyMigrations();
    writeFileSync(join(old, '20261001090000_backdated.sql'), readFileSync(join(old, BASE_FILE)));
    expect(check(old)).toThrow(/20261001090000_backdated\.sql is not a reviewed migration file/);
    const notes = copyMigrations();
    writeFileSync(join(notes, 'README.md'), 'notes\n');
    expect(check(notes)).toThrow(/README\.md is not a reviewed migration file/);
  });

  it('a renamed file', () => {
    const dir = copyMigrations();
    renameSync(join(dir, B_FILE), join(dir, `${B_FILE.slice(0, 14)}_renamed.sql`));
    expect(check(dir)).toThrow(new RegExp(`has the version of the reviewed ${B_FILE} but a different file name`));
  });

  it('a directory or other non-regular entry under a reviewed name', () => {
    const dir = copyMigrations();
    unlinkSync(join(dir, A_FILE));
    mkdirSync(join(dir, A_FILE));
    expect(check(dir)).toThrow(new RegExp(`${A_FILE} is not a regular file`));
  });

  it('a missing manifest entry and a wrong (but well-formed) SHA-256', () => {
    const dir = copyMigrations();
    expect(check(dir, MIGRATION_INTEGRITY_MANIFEST.filter((e) => e.file !== B_FILE))).toThrow(
      new RegExp(`reviewed migration ${B_FILE} has no approved SHA-256`),
    );
    const other = MIGRATION_INTEGRITY_MANIFEST[0].sha256;
    const swapped = MIGRATION_INTEGRITY_MANIFEST.map((e) => (e.file === A_FILE ? { ...e, sha256: other } : e));
    expect(check(dir, swapped)).toThrow(differs(A_FILE));
    const random = MIGRATION_INTEGRITY_MANIFEST.map((e) => (e.file === B_FILE ? { ...e, sha256: '0'.repeat(64) } : e));
    expect(check(dir, random)).toThrow(differs(B_FILE));
  });

  it('invalid UTF-8 and a bare CR in a real migration copy', () => {
    const utf = copyMigrations();
    editBytes(utf, A_FILE, (b) => Buffer.concat([b, Buffer.from([0x2d, 0x2d, 0x20, 0xc3, 0x28, 0x0a])]));
    expect(check(utf)).toThrow(new RegExp(`${A_FILE} is not valid UTF-8`));
    const cr = copyMigrations('lf');
    editText(cr, B_FILE, (s) => s.replace('\n', '\r'));
    expect(check(cr)).toThrow(new RegExp(`${B_FILE} has a bare CR`));
  });

  it('reports every changed file, not only the first', () => {
    const dir = copyMigrations();
    for (const file of [BASE_FILE, B_FILE]) editText(dir, file, (s) => `${s}-- x\n`);
    expect(check(dir)).toThrow(new RegExp(`in 2 file\\(s\\):\\n  ${BASE_FILE}: [^\\n]+\\n  ${B_FILE}: `));
  });

  it('a file changed after the plan but before the re-check right before db push (no cached result)', () => {
    const dir = copyMigrations();
    expect(check(dir)).not.toThrow(); // plan step
    editText(dir, A_FILE, (s) => s.replace(';', '; drop table if exists shops;'));
    expect(check(dir)).toThrow(differs(A_FILE)); // re-check before db push
    editText(dir, A_FILE, (s) => s.replace('; drop table if exists shops;', ';'));
    expect(check(dir)).not.toThrow(); // re-read from disk again, nothing remembered
  });

  it('an unreadable migrations directory', () => {
    expect(check(join(tmpRoot, 'does-not-exist'))).toThrow(/can not read the migrations directory/);
  });
});

describe('CLI scripts (independent of the working directory)', () => {
  const tsx = join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const run = (script: string, args: string[], cwd: string, env: Record<string, string> = {}) => {
    const r = spawnSync(process.execPath, [tsx, join(REPO, 'scripts', script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const elsewhere = mkdtempSync(join(tmpRoot, 'cwd-'));

  it('pnpm check:migration-integrity: passes for the real set, from any working directory', () => {
    for (const cwd of [REPO, elsewhere]) {
      const r = run('check-migration-integrity.ts', [], cwd);
      expect(r.status, r.stderr).toBe(0);
      for (const { file, sha256 } of MIGRATION_INTEGRITY_MANIFEST) expect(r.stdout).toContain(`OK  ${sha256}  ${file}`);
      expect(r.stdout).toContain('all 25 reviewed migration file(s)');
      expect(r.stdout).toContain('(baseline 11, 3A 5, 3B 4, 4A 1, 4B 1, 5A 1, 5B 1, 5C 1)');
    }
  });

  it('hash: prints the canonical SHA-256 (CRLF → LF) and never writes; errors exit non-zero', () => {
    const dir = copyMigrations('crlf');
    const r = run('check-migration-integrity.ts', ['hash', join(dir, A_FILE)], elsewhere);
    expect(r.status, r.stderr).toBe(0);
    const approved = MIGRATION_INTEGRITY_MANIFEST.find((e) => e.file === A_FILE)!.sha256;
    expect(r.stdout.trim()).toBe(`${approved}  ${join(dir, A_FILE)}`);
    const badCr = join(elsewhere, 'bad.sql');
    writeFileSync(badCr, 'a\rb\n');
    expect(run('check-migration-integrity.ts', ['hash', badCr], elsewhere).status).toBe(1);
    expect(run('check-migration-integrity.ts', ['hash'], elsewhere).status).toBe(1);
    expect(run('check-migration-integrity.ts', ['hash', join(elsewhere, 'missing.sql')], elsewhere).status).toBe(1);
    expect(run('check-migration-integrity.ts', ['bogus'], elsewhere).status).toBe(1);
  });

  it('a tampered checkout makes the CLI exit non-zero (temporary copy of scripts + migrations)', () => {
    // The script resolves supabase/migrations from its own location, so a copied tree checks its own copied files.
    const root = mkdtempSync(join(tmpRoot, 'repo-'));
    mkdirSync(join(root, 'scripts', 'lib'), { recursive: true });
    for (const f of ['check-migration-integrity.ts']) {
      writeFileSync(join(root, 'scripts', f), readFileSync(join(REPO, 'scripts', f)));
    }
    for (const f of ['migration-plan.ts', 'migration-integrity.ts', 'migration-integrity-manifest.ts']) {
      writeFileSync(join(root, 'scripts', 'lib', f), readFileSync(join(REPO, 'scripts', 'lib', f)));
    }
    mkdirSync(join(root, 'supabase'));
    renameSync(copyMigrations(), join(root, 'supabase', 'migrations'));
    const runCopy = (script: string, args: string[] = []) => {
      const r = spawnSync(process.execPath, [tsx, join(root, 'scripts', script), ...args], { cwd: REPO, encoding: 'utf8' });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr };
    };
    expect(runCopy('check-migration-integrity.ts').status).toBe(0); // intact copy passes
    editText(join(root, 'supabase', 'migrations'), B_FILE, (s) => `${s}-- tampered\n`);
    const integrity = runCopy('check-migration-integrity.ts');
    expect(integrity.status).toBe(1);
    expect(integrity.stderr).toMatch(new RegExp(differs(B_FILE).source.replace(/\$$/, '')));
    expect(integrity.stdout).toBe('');
  });
});

// Expand/Contract: 3B (stock_status projection) is the Expand step; the Contract step (3C: revoke the table SELECT on
// product_variants from anon / authenticated, column grants without stock_quantity) is NOT part of this release.
describe('stock status: Expand only, no Contract (3C) in this release', () => {
  const STOCK_FILE = '20261102090100_stock_status_projection.sql';
  /** SQL without `--` comments, whitespace collapsed, lower case: only executable statements are matched. */
  const sqlOf = (file: string) =>
    readFileSync(join(DEFAULT_MIGRATIONS_DIR, file), 'utf8')
      .replace(/--[^\n]*/g, ' ')
      .replace(/\s+/g, ' ')
      .toLowerCase();

  it('the release has exactly the Expand stages 3A, 3B, 4A, 4B, 5A, 5B and 5C; no 3C stage and no migration after 5C', () => {
    expect(MIGRATION_STAGES.map((s) => s.id)).toEqual(['3A', '3B', '4A', '4B', '5A', '5B', '5C']);
    expect(MIGRATION_STAGES[1].files).toContain(STOCK_FILE);
    expect(readdirSync(DEFAULT_MIGRATIONS_DIR).sort()).toEqual([...REVIEWED_MIGRATION_FILES].sort());
    expect(REVIEWED_MIGRATION_FILES.at(-1)).toBe('20261208090100_warehouses_orders.sql');
  });

  describe('5B (warehouses, part 1)', () => {
    const file = MIGRATION_STAGES[5].files[0];
    const sql = sqlOf(file);
    const top = sql.replace(/\$\$[\s\S]*?\$\$/g, ' '); // statements outside function bodies
    /** Lines of one function (from its `create or replace function` line to the closing `$$;`), CRLF-safe. */
    const body = (migration: string, signature: string) => {
      const text = readFileSync(join(DEFAULT_MIGRATIONS_DIR, migration), 'utf8').replace(/\r\n/g, '\n');
      const start = text.indexOf(`create or replace function ${signature}`);
      expect(start, `${signature} in ${migration}`).toBeGreaterThanOrEqual(0);
      return text.slice(start, text.indexOf('\n$$;', start) + 4).split('\n');
    };

    it('is Expand: nothing dropped except the one CHECK it widens, existing tables only gain nullable / defaulted columns', () => {
      expect([...top.matchAll(/\bdrop ([a-z]+ [a-z_.]+)/g)].map((m) => m[1])).toEqual(['constraint inventory_movements_reason_check']);
      const alters = [...top.matchAll(/alter table ([a-z_.]+) ([^;]+);/g)].map((m) => ({ table: m[1]!, body: m[2]! }));
      expect(alters.map((a) => a.table)).toEqual([
        'public.shops',
        'public.inventory_movements',
        'public.inventory_movements',
        'public.inventory_movements',
        'public.shop_warehouses',
        'public.variant_warehouse_stock',
      ]);
      expect(alters[0]!.body).toBe('add column multi_warehouse boolean not null default false');
      expect(alters[1]!.body).toBe('add column warehouse_id uuid references public.shop_warehouses (id) on delete set null');
      expect(alters[3]!.body).toMatch(/^add constraint inventory_movements_reason_check check \(reason in \('checkout', 'cancel_restore', 'admin_set', 'seed',/);
      for (const reason of ['admin_add', 'transfer_out', 'transfer_in', 'warehouse_seed', 'warehouse_collapse']) expect(alters[3]!.body).toContain(`'${reason}'`);
      expect(alters[4]!.body).toBe('enable row level security');
      expect(alters[5]!.body).toBe('enable row level security');
    });

    it('the flag is written only through admin_set_multi_warehouse: no UPDATE grant of any kind on shops', () => {
      expect(top).not.toMatch(/grant [^;]*\bupdate\b[^;]*on (table )?public\.shops\b/);
      expect(top).not.toMatch(/grant [^;]*on (table )?public\.shops\b/);
    });

    it('clients never get INSERT / UPDATE / DELETE on the new tables; anon never gets the number', () => {
      const grants = [...top.matchAll(/grant ([^;]+) on public\.(shop_warehouses|variant_warehouse_stock) to ([^;]+);/g)].map((m) => `${m[1]} on ${m[2]} to ${m[3]}`);
      expect(grants).toEqual([
        'all on shop_warehouses to service_role',
        'all on variant_warehouse_stock to service_role',
        'select (id, shop_id, name, address, description, sort_order, is_active) on shop_warehouses to anon, authenticated',
        'select (variant_id, warehouse_id, shop_id, stock_status) on variant_warehouse_stock to anon, authenticated',
      ]);
      expect(top).toContain('revoke all on public.shop_warehouses from public, anon, authenticated;');
      expect(top).toContain('revoke all on public.variant_warehouse_stock from public, anon, authenticated;');
      expect(top).not.toMatch(/grant [^;]*quantity/);
    });

    it('stock_status of the per-warehouse row has the thresholds of product_variants (3B)', () => {
      const threshold = "case when quantity <= 0 then 'out_of_stock' when quantity <= 2 then 'low_stock' else 'in_stock' end";
      expect(top).toContain(threshold);
      expect(sqlOf(STOCK_FILE).replace(/stock_quantity/g, 'quantity')).toContain(threshold);
    });

    it('every new public function: no EXECUTE for anon, authenticated + service_role only, membership checked inside', () => {
      const created = [...new Set([...top.matchAll(/create or replace function (public\.[a-z0-9_]+)\(/g)].map((m) => m[1]!))].sort();
      expect(created).toEqual([
        'public.admin_add_variant_warehouse_stock',
        'public.admin_delete_warehouse',
        'public.admin_reorder_warehouses',
        'public.admin_set_multi_warehouse',
        'public.admin_set_variant_stock',
        'public.admin_set_variant_warehouse_stock',
        'public.admin_set_warehouse_active',
        'public.admin_transfer_variant_stock',
        'public.admin_upsert_warehouse',
        'public.admin_variant_warehouse_stock',
      ]);
      for (const fn of created) {
        expect(top, fn).toMatch(new RegExp(`revoke all on function ${fn.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
        expect(top, fn).toMatch(new RegExp(`grant execute on function ${fn.replace('.', '\\.')}\\([^)]*\\) to authenticated, service_role;`));
      }
      expect(sql.match(/public\.is_shop_member\(/g)!.length).toBeGreaterThanOrEqual(created.length);
      // Private helpers are never granted.
      expect(top).not.toMatch(/grant [^;]*on function private\./);
    });

    it('shop_delete_begin equals its 5A definition plus the two deletes of the new tables, in the intended place', () => {
      const before = body('20261202090000_platform_shop_marks.sql', 'private.shop_delete_begin(');
      const after = body(file, 'private.shop_delete_begin(');
      expect(after.filter((line) => !before.includes(line))).toEqual([
        '  delete from public.variant_warehouse_stock where shop_id = p_shop.id;',
        '  delete from public.shop_warehouses where shop_id = p_shop.id;',
      ]);
      expect(before.filter((line) => !after.includes(line))).toEqual([]);
      expect(after).toHaveLength(before.length + 2);
      // After the orders and the journal, before the variants.
      const at = (needle: string) => after.findIndex((l) => l.includes(needle));
      expect(at('delete from public.orders')).toBeLessThan(at('delete from public.variant_warehouse_stock'));
      expect(at('delete from public.inventory_movements')).toBeLessThan(at('delete from public.variant_warehouse_stock'));
      expect(at('delete from public.variant_warehouse_stock')).toBeLessThan(at('delete from public.shop_warehouses'));
      expect(at('delete from public.shop_warehouses')).toBeLessThan(at('delete from public.product_variants'));
    });

    it('admin_set_variant_stock equals its 20261014090200 definition plus the use_warehouses branch', () => {
      const before = body('20261014090200_order_functions.sql', 'public.admin_set_variant_stock(');
      const after = body(file, 'public.admin_set_variant_stock(');
      expect(after.filter((line) => !before.includes(line))).toEqual([
        '  if exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then',
        "    raise exception 'use_warehouses' using errcode = 'P0001';",
      ]);
      expect(before.filter((line) => !after.includes(line))).toEqual([]);
      expect(after).toHaveLength(before.length + 4);
      // The branch stands after the membership check: a stranger never learns the flag.
      const text = after.join('\n');
      expect(text.indexOf('is_shop_member')).toBeLessThan(text.indexOf('use_warehouses'));
    });
  });

  describe('5C (warehouses, part 2: orders)', () => {
    const file = MIGRATION_STAGES[6].files[0];
    const sql = sqlOf(file);
    const top = sql.replace(/\$\$[\s\S]*?\$\$/g, ' '); // statements outside function bodies
    /** Trimmed lines of one function (from its `create or replace function` line to the closing `$$;`), CRLF-safe. */
    const body = (migration: string, head: string) => {
      const text = readFileSync(join(DEFAULT_MIGRATIONS_DIR, migration), 'utf8').replace(/\r\n/g, '\n');
      const start = text.indexOf(`create or replace function ${head}`);
      expect(start, `${head} in ${migration}`).toBeGreaterThanOrEqual(0);
      return text
        .slice(start, text.indexOf('\n$$;', start) + 4)
        .split('\n')
        .map((l) => l.trim());
    };
    const STAGE_4B = MIGRATION_STAGES[3].files[0];
    /** What changed against the previous definition: lines that disappeared, lines that are new, and the old lines in order. */
    const compare = (before: string[], after: string[]) => {
      const afterSet = new Set(after);
      const beforeSet = new Set(before);
      const kept = before.filter((l) => afterSet.has(l));
      let at = 0;
      for (const line of after) if (at < kept.length && line === kept[at]) at += 1;
      return {
        removed: before.filter((l) => !afterSet.has(l)),
        added: after.filter((l) => !beforeSet.has(l)),
        /** Every old line that is still there keeps its place (the new lines are only inserted between them). */
        inOrder: at === kept.length,
      };
    };

    it('the only change of an existing table: one ALTER (four clauses) and one index; nothing granted to a client; one old function dropped', () => {
      expect([...top.matchAll(/\bdrop (function public\.[a-z_0-9]+\([^)]*\))/g)].map((m) => m[1])).toEqual([
        'function public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint)',
      ]);
      expect([...top.matchAll(/\bdrop /g)]).toHaveLength(1);
      const alters = [...top.matchAll(/alter table ([a-z_.]+)\s+([^;]+);/g)].map((m) => ({ table: m[1]!, body: m[2]!.replace(/\s+/g, ' ') }));
      expect(alters.map((a) => a.table)).toEqual(['public.orders']);
      expect(alters[0]!.body).toBe(
        'add column warehouse_id uuid, add column warehouse_snapshot jsonb, add constraint orders_warehouse_fkey foreign key (shop_id, warehouse_id) references public.shop_warehouses (shop_id, id) on delete restrict, add constraint orders_warehouse_snapshot_check check (warehouse_snapshot is null or warehouse_id is not null)',
      );
      expect([...top.matchAll(/create (?:unique )?index ([a-z_]+) on ([^;]+);/g)].map((m) => `${m[1]} on ${m[2]}`)).toEqual([
        'orders_warehouse_idx on public.orders (shop_id, warehouse_id) where warehouse_id is not null',
      ]);
      // No grant of any column of orders (they are written only by create_order_v2), no policy, no new table.
      expect(top).not.toMatch(/\bgrant [^;]*on (table )?public\.orders\b/);
      expect(top).not.toMatch(/create (or replace )?(policy|table)|drop policy/);
    });

    it('create_order_v2: 12 arguments (the warehouse last, default null), service_role only; the other new functions are private', () => {
      const created = [...top.matchAll(/create or replace function (public\.[a-z0-9_]+)\(/g)].map((m) => m[1]!).sort();
      expect(created).toEqual([
        'public.admin_delete_warehouse',
        'public.admin_set_order_status',
        'public.create_order_v2',
        'public.order_to_json',
        'public.platform_create_demo_shop',
      ]);
      expect(sql).toContain('p_expected_total_minor bigint, p_warehouse_id uuid default null )');
      const signature = 'public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint, uuid)';
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role;`);
      // Nothing else is (re)granted: create or replace keeps the privileges of the functions that already existed.
      expect(top).not.toMatch(/\bgrant [^;]*\b(anon|authenticated)\b/);
      for (const helper of ['shop_open_warehouse_orders(uuid)', 'warehouse_has_orders(uuid)', 'order_restore_warehouse(uuid, uuid)']) {
        expect(top).toContain(`revoke all on function private.${helper} from public, anon, authenticated;`);
      }
      expect(top).not.toMatch(/grant [^;]*on function private\./);
    });

    it('admin_delete_warehouse equals its 5B definition plus ONE line: the lock on the stock rows, before they are looked at', () => {
      const before = body('20261208090000_warehouses_core.sql', 'public.admin_delete_warehouse(');
      const after = body(file, 'public.admin_delete_warehouse(');
      const { removed, added, inOrder } = compare(before, after);
      expect(removed).toEqual([]);
      expect(added).toEqual(['perform 1 from public.variant_warehouse_stock s where s.warehouse_id = p_warehouse_id order by s.variant_id for update;']);
      expect(inOrder).toBe(true);
      expect(after).toHaveLength(before.length + 1);
      const text = after.join('\n');
      expect(text.indexOf('where w.id = p_warehouse_id for update;')).toBeLessThan(text.indexOf('order by s.variant_id for update;'));
      expect(text.indexOf('order by s.variant_id for update;')).toBeLessThan(text.indexOf('s.quantity > 0'));
    });

    it('create_order_v2 equals its 4B definition plus the warehouse branches', () => {
      const { removed, inOrder } = compare(body(STAGE_4B, 'public.create_order_v2('), body(file, 'public.create_order_v2('));
      expect(removed).toEqual([
        'p_expected_total_minor bigint',
        'status, currency, total_minor, idempotency_key, request_hash, stock_state, is_test',
        "'new', v_shop.currency, v_total, p_idempotency_key, p_request_hash, 'deducted', false",
        'insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key)',
        "'checkout:' || v_order_id::text || ':' || v_row.variant_id::text);",
      ]);
      // Every old line is still there, in the same order.
      expect(inOrder).toBe(true);
      // Without the option the new block is skipped and p_warehouse_id is ignored: the guard is `if v_multi`, read AFTER the variant locks.
      const text = body(file, 'public.create_order_v2(').join('\n');
      expect(text.indexOf('for update of v;')).toBeLessThan(text.indexOf('select s.multi_warehouse into v_multi'));
      expect(text.indexOf("raise exception 'warehouse_required'")).toBeLessThan(text.indexOf("raise exception 'warehouse_unavailable'"));
      // The idempotent replay is answered BEFORE the warehouse is looked at (a later disabled warehouse never fails a repeat).
      expect(text.indexOf("'replayed', true")).toBeLessThan(text.indexOf('warehouse_unavailable'));
    });

    it('order_to_json adds ONE line: the warehouse keys, only when the order has a warehouse', () => {
      const { removed, added } = compare(body(STAGE_4B, 'public.order_to_json('), body(file, 'public.order_to_json('));
      expect(removed).toEqual([]);
      expect(added).toEqual([
        "|| case when o.warehouse_id is not null then jsonb_build_object('warehouse_id', o.warehouse_id, 'warehouse', o.warehouse_snapshot) else '{}'::jsonb end",
      ]);
    });

    it('admin_set_order_status and cancel_open_test_orders: the old restore stays, the warehouse restore is a branch', () => {
      const cases = [
        {
          from: '20261014090200_order_functions.sql',
          head: 'public.admin_set_order_status(',
          removed: [
            'insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key, actor_user_id)',
            "'cancel:' || v_order.id::text || ':' || v_item.id::text, (select auth.uid()))",
          ],
        },
        {
          from: '20261030090000_owner_change_security.sql',
          head: 'private.cancel_open_test_orders(',
          removed: [
            'select o.id, o.stock_state from public.orders o',
            'insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key, actor_user_id)',
            "'cancel:' || v_order.id::text || ':' || v_item.id::text, p_actor)",
          ],
        },
      ];
      for (const c of cases) {
        const { removed, inOrder } = compare(body(c.from, c.head), body(file, c.head));
        expect(removed, c.head).toEqual(c.removed);
        expect(inOrder, c.head).toBe(true);
        const text = body(file, c.head).join('\n');
        // The variants are locked first, then the target is read; the old UPDATE of the total stays as the `else` of the branch.
        expect(text.indexOf('order by v.id for update;'), c.head).toBeLessThan(text.indexOf('v_target := private.order_restore_warehouse('));
        const branch = text.indexOf('if v_target is not null then');
        const otherwise = text.indexOf('else', branch);
        expect(branch, c.head).toBeGreaterThan(0);
        expect(otherwise, c.head).toBeGreaterThan(branch);
        expect(text.indexOf('stock_quantity = stock_quantity + v_item.quantity'), c.head).toBeGreaterThan(otherwise);
      }
    });

    it('platform_create_demo_shop equals its 4B definition plus the flag and one block that clones warehouses and their stock', () => {
      const { removed, inOrder, added } = compare(body(STAGE_4B, 'public.platform_create_demo_shop('), body(file, 'public.platform_create_demo_shop('));
      expect(removed).toEqual([
        'age_restriction, info, settings, telegram, delivery_enabled, pickup_enabled, pickup_instructions',
        'v_tpl.delivery_enabled, v_tpl.pickup_enabled, v_tpl.pickup_instructions',
      ]);
      expect(inOrder).toBe(true);
      expect(added).toContain('age_restriction, info, settings, telegram, delivery_enabled, pickup_enabled, pickup_instructions, multi_warehouse');
      expect(added).toContain('v_tpl.delivery_enabled, v_tpl.pickup_enabled, v_tpl.pickup_instructions, v_tpl.multi_warehouse');
      expect(added).toContain('if v_tpl.multi_warehouse then');
    });

    it('shop_delete_begin is NOT redefined here: the cleanup of part 1 already deletes orders before warehouses', () => {
      expect(sql).not.toContain('shop_delete_begin');
      const clean = body('20261208090000_warehouses_core.sql', 'private.shop_delete_begin(').join('\n');
      expect(clean.indexOf('delete from public.orders')).toBeLessThan(clean.indexOf('delete from public.shop_warehouses'));
    });
  });

  it('5A (platform shop marks) is additive and private: new table with RLS and no client grants, service_role-only functions, nothing dropped or altered', () => {
    const file = MIGRATION_STAGES[4].files[0];
    const sql = sqlOf(file);
    const top = sql.replace(/\$\$[\s\S]*?\$\$/g, ' '); // statements outside function bodies
    expect(top, file).not.toMatch(/\bdrop\b/);
    expect(top, file).not.toMatch(/\balter table (?!private\.platform_shop_marks enable row level security)/);
    expect(top, file).not.toMatch(/\b(update|delete from|insert into) (public|private)\./);
    expect(top, file).not.toMatch(/\bgrant [^;]*\b(anon|authenticated)\b/);
    // The only table: private, RLS on without a policy, every client role revoked.
    expect([...top.matchAll(/create table ([a-z_.]+) /g)].map((m) => m[1])).toEqual(['private.platform_shop_marks']);
    expect(top).toContain('alter table private.platform_shop_marks enable row level security;');
    expect(top).not.toMatch(/create policy/);
    expect(top).toContain('revoke all on private.platform_shop_marks from public, anon, authenticated;');
    // The mark is bound to the shop by a cascading key and limited to the three values by a check.
    expect(top).toContain('shop_id uuid primary key references public.shops (id) on delete cascade');
    expect(top).toContain("check (mark in ('interested', 'declined', 'ready_to_ship'))");
    // Both public functions: platform admins only (SQL) and service_role only (EXECUTE).
    const created = [...new Set([...top.matchAll(/create or replace function (public\.[a-z0-9_]+)\(/g)].map((m) => m[1]!))].sort();
    expect(created).toEqual(['public.platform_list_shops', 'public.platform_set_shop_mark']);
    for (const fn of created) {
      expect(top, fn).toMatch(new RegExp(`revoke all on function ${fn.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
      expect(top, fn).toMatch(new RegExp(`grant execute on function ${fn.replace('.', '\\.')}\\([^)]*\\) to service_role;`));
    }
    expect(sql.match(/perform private\.assert_platform_admin\(p_actor\)/g)).toHaveLength(2);
    // Step 1 of every deletion purges the mark itself: private.shop_leftover_rows refuses to go on while any table with a
    // shop_id column still holds a row of the shop, and the shop row (with its cascade) stays until finalize.
    expect(top).toContain('create or replace function private.shop_delete_begin(p_actor uuid, p_shop public.shops, p_step_up_at timestamptz)');
    expect(sql).toContain('delete from private.platform_shop_marks where shop_id = p_shop.id;');
    expect(top).toContain('revoke all on function private.shop_delete_begin(uuid, public.shops, timestamptz) from public, anon, authenticated;');
  });

  it('5A keeps shop_delete_begin identical to its 4B definition apart from the purge of the mark', () => {
    const body = (file: string) => {
      const text = readFileSync(join(DEFAULT_MIGRATIONS_DIR, file), 'utf8').replace(/\r\n/g, '\n');
      const start = text.indexOf('create or replace function private.shop_delete_begin(');
      return text.slice(start, text.indexOf('\n$$;', start) + 4).split('\n');
    };
    const before = body(MIGRATION_STAGES[3].files[0]);
    const after = body(MIGRATION_STAGES[4].files[0]);
    expect(after.filter((line) => !before.includes(line))).toEqual(['  delete from private.platform_shop_marks where shop_id = p_shop.id;']);
    expect(before.filter((line) => !after.includes(line))).toEqual([]);
    expect(after).toHaveLength(before.length + 1);
  });

  it('4B (admin, discounts, Telegram communications) is Expand: existing tables only gain nullable columns, nothing is dropped or revoked from a table, every public function is service_role only', () => {
    const file = MIGRATION_STAGES[3].files[0];
    const sql = sqlOf(file);
    // Statements outside function bodies ($$ … $$): what the migration itself executes.
    const top = sql.replace(/\$\$[\s\S]*?\$\$/g, ' ');
    expect(top, file).not.toMatch(/\bdrop\b/);
    expect(top, file).not.toMatch(/\b(rename|alter column|set not null|drop not null|set default)\b/);
    // Only DDL and privileges: no row of any table is written by the migration itself (data changes happen only
    // inside the RPCs it defines).
    const statements = top.split(';').map((s) => s.trim()).filter(Boolean);
    expect(statements.length).toBeGreaterThan(50);
    for (const statement of statements) {
      expect(statement).toMatch(/^(select set_config\(|alter table |grant |revoke |create (table|index|unique index|trigger|or replace function) )/);
    }

    // Existing tables: ADD COLUMN only, every new column nullable and without a default (no table rewrite, and the
    // frontend / Edge Functions deployed before this stage keep reading and writing the tables as before).
    const alters = [...top.matchAll(/alter table ([a-z_.]+) ([^;]+);/g)].map((m) => ({ table: m[1]!, body: m[2]! }));
    expect(alters.map((a) => a.table).sort()).toEqual(['private.shop_bot_welcome', 'private.shop_deletions', 'public.order_items', 'public.products']);
    for (const { table, body } of alters) {
      expect(body, table).toMatch(/^add column /);
      expect(body, table).not.toMatch(/\bnot null\b|\bdefault\b/);
    }

    // The only grants to a browser role: writing the new discount column of a product (RLS still decides the rows).
    const browserGrants = [...top.matchAll(/grant [^;]*\b(?:anon|authenticated)\b[^;]*;/g)].map((m) => m[0]);
    expect(browserGrants).toEqual([
      'grant insert (discount_price_minor) on public.products to authenticated;',
      'grant update (discount_price_minor) on public.products to authenticated;',
    ]);
    // Revokes only close new private objects and functions; no privilege is taken from an existing public table.
    for (const revoke of [...top.matchAll(/revoke [^;]+;/g)].map((m) => m[0])) {
      expect(revoke).toMatch(/^revoke all on (function public\.|all functions in schema private |sequence private\.|private\.)/);
      expect(revoke).toMatch(/ from public, anon, authenticated;$/);
    }

    const created = [...new Set([...top.matchAll(/create or replace function (public\.[a-z0-9_]+)\(/g)].map((m) => m[1]!))];
    expect(created.length).toBeGreaterThan(0);
    for (const fn of created) {
      expect(top, fn).toMatch(new RegExp(`revoke all on function ${fn.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
      expect(top, fn).toMatch(new RegExp(`grant execute on function ${fn.replace('.', '\\.')}\\([^)]*\\) to service_role;`));
    }
    // RPCs that existed before this stage are replaced in place (same name and arguments), never dropped: the Edge
    // Functions deployed before 4B keep calling them.
    for (const kept of [
      'public.order_to_json(p_order_id uuid)',
      'public.platform_create_demo_shop(p_actor uuid, p_template_id uuid, p_slug text, p_name text)',
      'public.platform_demo_delete_begin(p_actor uuid, p_shop_id uuid, p_confirm_slug text)',
    ]) {
      expect(top, kept).toContain(`create or replace function ${kept}`);
    }
    expect(top).toMatch(/create or replace function public\.create_order_v2\( p_shop_slug text, p_customer_tg_id bigint, p_customer_snapshot jsonb, p_items jsonb, p_idempotency_key uuid, p_request_hash text, p_fulfillment_method text, p_delivery_address text, p_comment text, p_expected_currency text, p_expected_total_minor bigint \)/);
  });

  it('4A (bot connection) is additive: no drop, no change of an existing table, every new public function service_role only', () => {
    const file = MIGRATION_STAGES[2].files[0];
    const sql = sqlOf(file);
    expect(sql, file).not.toMatch(/\bdrop (table|column|function|schema|policy|view|index)\b/);
    expect(sql, file).not.toMatch(/\balter table (public|private|vault)\./);
    expect(sql, file).not.toMatch(/\b(update|delete from|insert into) public\./);
    expect(sql, file).not.toMatch(/\bgrant [^;]*\b(anon|authenticated)\b/);
    const created = [...sql.matchAll(/create or replace function (public\.[a-z_]+)\(/g)].map((m) => m[1]!);
    expect(created.length).toBeGreaterThan(0);
    for (const fn of created) {
      expect(sql, fn).toMatch(new RegExp(`revoke all on function ${fn.replace('.', '\\.')}\\([^)]*\\) from public, anon, authenticated;`));
      expect(sql, fn).toMatch(new RegExp(`grant execute on function ${fn.replace('.', '\\.')}\\([^)]*\\) to service_role;`));
    }
  });

  it('3B adds stock_status and admin_variant_stock and keeps admin_variant_stock away from anon', () => {
    const sql = sqlOf(STOCK_FILE);
    expect(sql).toContain('alter table public.product_variants add column stock_status text generated always as');
    expect(sql).toContain('create or replace function public.admin_variant_stock(p_shop_id uuid)');
    expect(sql).toContain('not public.is_shop_member(p_shop_id)');
    expect(sql).toContain('revoke all on function public.admin_variant_stock(uuid) from public, anon, authenticated;');
    expect(sql).toContain('grant execute on function public.admin_variant_stock(uuid) to authenticated, service_role;');
    expect(sql).not.toMatch(/grant [^;]*on function public\.admin_variant_stock[^;]*\banon\b/);
  });

  it('no migration revokes SELECT on product_variants or narrows it to column grants (that is the Contract step)', () => {
    for (const file of REVIEWED_MIGRATION_FILES) {
      const sql = sqlOf(file);
      expect(sql, file).not.toMatch(/revoke [^;]*\bselect\b[^;]*on (table )?public\.product_variants\b/);
      expect(sql, file).not.toMatch(/revoke all [^;]*on (table )?public\.product_variants\b/);
      expect(sql, file).not.toMatch(/grant select ?\([^)]*\) on (table )?public\.product_variants\b/);
    }
    // The baseline (20261014090100) revokes everything and then grants SELECT on product_variants again; a release
    // stage must not revoke table privileges wholesale.
    for (const file of MIGRATION_STAGES.flatMap((s) => s.files)) {
      expect(sqlOf(file), file).not.toMatch(/revoke [^;]*on all tables in schema public[^;]*\b(anon|authenticated)\b/);
    }
  });
});
