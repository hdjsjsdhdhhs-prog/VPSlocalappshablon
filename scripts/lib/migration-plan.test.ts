import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APPLIED_BASELINE_MIGRATION_FILES,
  assertLocalMigrationFiles,
  assertManifestValid,
  MIGRATION_STAGES,
  planVpsMigrations,
  REVIEWED_MIGRATION_FILES,
  REVIEWED_MIGRATIONS,
} from './migration-plan';

const v = (file: string) => file.slice(0, 14);
const A_FILES = [...MIGRATION_STAGES[0].files];
const B_FILES = [...MIGRATION_STAGES[1].files];
const C_FILES = [...MIGRATION_STAGES[2].files];
const D_FILES = [...MIGRATION_STAGES[3].files];
const E_FILES = [...MIGRATION_STAGES[4].files];
const F_FILES = [...MIGRATION_STAGES[5].files];
const G_FILES = [...MIGRATION_STAGES[6].files];
// After every reviewed version (an unknown migration added later).
const EXTRA = '20261220090000';

describe('reviewed manifest', () => {
  it('is exactly the reviewed baseline followed by the ordered stages, by explicit file name', () => {
    expect(APPLIED_BASELINE_MIGRATION_FILES).toEqual([
      '20261014090000_core_schema.sql',
      '20261014090100_access_control.sql',
      '20261014090200_order_functions.sql',
      '20261014090300_storage.sql',
      '20261014090400_fix_create_order_locking.sql',
      '20261014090500_fix_theme_validation_nulls.sql',
      '20261017090000_harden_function_privileges.sql',
      '20261025090000_telegram_notifications_and_platform_admin.sql',
      '20261025090100_notification_secret_cleanup.sql',
      '20261026090000_fulfillment_and_demo_lifecycle.sql',
      '20261026100000_admin_catalog_delete.sql',
    ]);
    expect(MIGRATION_STAGES.map((s) => s.id)).toEqual(['3A', '3B', '4A', '4B', '5A', '5B', '5C']);
    expect(A_FILES).toEqual([
      '20261030090000_owner_change_security.sql',
      '20261030090100_checkout_demo_guard_and_limits.sql',
      '20261031090000_handover_reservation.sql',
      '20261101090000_handover_invite_cooldown_and_stale_release.sql',
      '20261101100000_handover_cancel_keeps_live_reservation.sql',
    ]);
    expect(B_FILES).toEqual([
      '20261102090000_platform_admin_mfa.sql',
      '20261102090100_stock_status_projection.sql',
      '20261102090200_demo_shop_deletion.sql',
      '20261102090300_platform_admin_mfa_recovery.sql',
    ]);
    expect(C_FILES).toEqual(['20261107090000_telegram_bot_connection.sql']);
    expect(D_FILES).toEqual(['20261113090000_stage_4b_admin_discounts_broadcasts.sql']);
    expect(E_FILES).toEqual(['20261202090000_platform_shop_marks.sql']);
    expect(F_FILES).toEqual(['20261208090000_warehouses_core.sql']);
    expect(G_FILES).toEqual(['20261208090100_warehouses_orders.sql']);
    expect(REVIEWED_MIGRATION_FILES).toHaveLength(25);
    expect(() => assertManifestValid()).not.toThrow();
  });

  it('the manifest self-check rejects patterns, bad names and wrong order', () => {
    expect(() => assertManifestValid(['20261030090000_*.sql'])).toThrow(/not an exact/);
    expect(() => assertManifestValid(['2026103009000_short.sql'])).toThrow(/not an exact/);
    expect(() => assertManifestValid(['20261030090000_Owner.sql'])).toThrow(/not an exact/);
    expect(() => assertManifestValid([A_FILES[1]!, A_FILES[0]!])).toThrow(/strictly after/);
    expect(() => assertManifestValid([A_FILES[0]!, A_FILES[0]!])).toThrow(/strictly after/);
  });

  it('supabase/migrations contains exactly the reviewed file names', () => {
    const local = readdirSync(join(process.cwd(), 'supabase', 'migrations'));
    expect(() => assertLocalMigrationFiles(local)).not.toThrow();
    expect([...local].sort()).toEqual([...REVIEWED_MIGRATION_FILES]);
  });

  it('local directory: wrong file name, unknown file and missing file are rejected', () => {
    const exact = [...REVIEWED_MIGRATION_FILES];
    for (const [i, f] of exact.entries()) {
      const renamed = exact.map((x, j) => (j === i ? `${v(f)}_renamed.sql` : x));
      expect(() => assertLocalMigrationFiles(renamed), f).toThrow(new RegExp(`version of the reviewed ${f} but a different file name`));
      const missing = exact.filter((x) => x !== f);
      expect(() => assertLocalMigrationFiles(missing), f).toThrow(new RegExp(`${f} is missing in supabase/migrations`));
    }
    expect(() => assertLocalMigrationFiles([...exact, `${EXTRA}_new.sql`])).toThrow(/is not a reviewed migration file/);
    expect(() => assertLocalMigrationFiles([...exact, 'README.md'])).toThrow(/is not a reviewed migration file/);
    expect(() => assertLocalMigrationFiles([...exact, `${A_FILES[0]!}.bak`])).toThrow(/different file name/);
  });
});

describe('planVpsMigrations: new empty VPS database (bootstrap)', () => {
  it('an empty ledger on an empty public schema bootstraps the whole reviewed set, in order', () => {
    const plan = planVpsMigrations({ appliedVersions: [], publicSchemaEmpty: true });
    expect(plan).toEqual({ mode: 'bootstrap', files: [...REVIEWED_MIGRATION_FILES] });
    expect(plan.files).toHaveLength(25);
  });

  it('an empty ledger but objects in public is NOT a new database: stop (never guess the state)', () => {
    expect(() => planVpsMigrations({ appliedVersions: [], publicSchemaEmpty: false })).toThrow(/not a new empty database/);
  });
});

describe('planVpsMigrations: ledger of an existing VPS database', () => {
  it('everything applied: skip', () => {
    expect(planVpsMigrations({ appliedVersions: REVIEWED_MIGRATIONS, publicSchemaEmpty: false })).toEqual({ mode: 'skip', files: [] });
  });

  it('every prefix of the manifest applies exactly the rest, in order (also after an interrupted run)', () => {
    for (let n = 1; n < REVIEWED_MIGRATIONS.length; n++) {
      const plan = planVpsMigrations({ appliedVersions: REVIEWED_MIGRATIONS.slice(0, n), publicSchemaEmpty: false });
      expect(plan, `${n} applied`).toEqual({ mode: 'apply', files: REVIEWED_MIGRATION_FILES.slice(n) });
    }
  });

  it('the order the database returned the ledger in does not matter', () => {
    const shuffled = [...REVIEWED_MIGRATIONS.slice(0, 5)].reverse();
    expect(planVpsMigrations({ appliedVersions: shuffled, publicSchemaEmpty: false }).files).toEqual(REVIEWED_MIGRATION_FILES.slice(5));
  });

  it('refuses a history with a gap (a later migration applied, an earlier one missing)', () => {
    const gap = REVIEWED_MIGRATIONS.filter((x) => x !== v(A_FILES[0]!));
    expect(() => planVpsMigrations({ appliedVersions: gap, publicSchemaEmpty: false })).toThrow(new RegExp(`${v(A_FILES[0]!)} is missing before it`));
    expect(() => planVpsMigrations({ appliedVersions: [REVIEWED_MIGRATIONS[1]!], publicSchemaEmpty: false })).toThrow(/is missing before it/);
  });

  it('refuses an unknown migration (the database is not the one this repository describes)', () => {
    expect(() => planVpsMigrations({ appliedVersions: [...REVIEWED_MIGRATIONS, EXTRA], publicSchemaEmpty: false })).toThrow(/unknown migration/);
    expect(() => planVpsMigrations({ appliedVersions: ['20200101000000'], publicSchemaEmpty: false })).toThrow(/unknown migration/);
  });

  it('refuses duplicates and malformed versions', () => {
    expect(() => planVpsMigrations({ appliedVersions: [REVIEWED_MIGRATIONS[0]!, REVIEWED_MIGRATIONS[0]!], publicSchemaEmpty: false })).toThrow(/twice/);
    for (const bad of ['', '2026', 'abc', '20261014090000.sql', '2026101409000x']) {
      expect(() => planVpsMigrations({ appliedVersions: [bad], publicSchemaEmpty: false }), bad).toThrow(/invalid version/);
    }
  });
});
