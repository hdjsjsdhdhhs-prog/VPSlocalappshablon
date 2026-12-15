/**
 * Reviewed migration manifest and the apply plan for the VPS database.
 *
 * This copy has no hosted Supabase project: the former production gate (it read `supabase migration list` /
 * `db push --dry-run` JSON of a linked hosted project) is gone. What stays is the useful part — an explicit, append-only
 * manifest of the reviewed files (checked against approved SHA-256 hashes by migration-integrity.ts) — plus a planner
 * for the ledger of the VPS database (`supabase_migrations.schema_migrations`, the same table the Supabase CLI keeps).
 *
 * How migrations reach the VPS: infra/scripts/apply-migrations.sh applies each pending file in its OWN transaction
 * together with its ledger row, so the ledger is always exact (a file is either fully applied and recorded, or not at
 * all). The shell script re-verifies the SHA-256 of every file before running it and refuses anything not in the
 * manifest. This module is the single source of truth for WHICH files and in WHAT order (infra/migrations.sha256 is
 * generated from it by scripts/vps-migration-manifest.ts).
 *
 * Reviewed manifest (explicit file names, no patterns, append-only):
 *   * APPLIED_BASELINE_MIGRATION_FILES — the original core history (kept under this name for the integrity manifest);
 *   * MIGRATION_STAGES — later groups in order (3A, 3B, 4A, 4B). A stage is only a label here: on a new VPS database
 *     everything is applied in one bootstrap run.
 */
export const APPLIED_BASELINE_MIGRATION_FILES = [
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
] as const;

export const MIGRATION_STAGES = [
  {
    id: '3A',
    files: [
      '20261030090000_owner_change_security.sql',
      '20261030090100_checkout_demo_guard_and_limits.sql',
      '20261031090000_handover_reservation.sql',
      '20261101090000_handover_invite_cooldown_and_stale_release.sql',
      '20261101100000_handover_cancel_keeps_live_reservation.sql',
    ],
  },
  {
    id: '3B',
    files: [
      '20261102090000_platform_admin_mfa.sql',
      '20261102090100_stock_status_projection.sql',
      '20261102090200_demo_shop_deletion.sql',
      '20261102090300_platform_admin_mfa_recovery.sql',
    ],
  },
  // Shop's own Telegram bot (tab «Подключение бота»): private tables, service-role RPCs, a trigger on private.shop_transfers.
  {
    id: '4A',
    files: ['20261107090000_telegram_bot_connection.sql'],
  },
  // Admin, discounts and Telegram communications (deletion of LIVE shops with step-up MFA, discount price, «Рассылка»,
  // buyer order notification, Premium emoji).
  {
    id: '4B',
    files: ['20261113090000_stage_4b_admin_discounts_broadcasts.sql'],
  },
  // Personal marks of platform administrators on shops (agent-bridge goal 3): one private table, one service-role RPC,
  // platform_list_shops gains the `mark` key.
  {
    id: '5A',
    files: ['20261202090000_platform_shop_marks.sql'],
  },
  // Several warehouses per shop (agent-bridge goal UX-3), part 1: schema, administration RPCs, privileges, cleanup on shop
  // deletion. Part 2 (orders and checkout by warehouse) follows as a separate stage.
  {
    id: '5B',
    files: ['20261208090000_warehouses_core.sql'],
  },
  // Several warehouses per shop, part 2: orders by warehouse (create_order_v2 with p_warehouse_id, cancellation, order_to_json,
  // DEMO clone) and the fix of a race in admin_delete_warehouse.
  {
    id: '5C',
    files: ['20261208090100_warehouses_orders.sql'],
  },
] as const;

export type StageId = (typeof MIGRATION_STAGES)[number]['id'];

const versionOf = (file: string) => file.slice(0, 14);

/** Every reviewed migration file, in apply order: baseline, then the stages. */
export const REVIEWED_MIGRATION_FILES: readonly string[] = [
  ...APPLIED_BASELINE_MIGRATION_FILES,
  ...MIGRATION_STAGES.flatMap((s) => s.files),
];
export const REVIEWED_MIGRATIONS: readonly string[] = REVIEWED_MIGRATION_FILES.map(versionOf);

const VERSION = /^\d{14}$/;
const REVIEWED_FILE = /^(\d{14})_[a-z0-9_]+\.sql$/;

function fail(reason: string): never {
  throw new Error(`Migration plan: ${reason}`);
}

/** Self-check of the manifest; runs at import time so a broken manifest can never produce a plan. */
export function assertManifestValid(files: readonly string[] = REVIEWED_MIGRATION_FILES): void {
  let previous = '';
  for (const file of files) {
    if (!REVIEWED_FILE.test(file)) fail(`manifest entry "${file}" is not an exact <14-digit version>_<name>.sql file name`);
    const v = versionOf(file);
    if (v <= previous) fail(`manifest entry ${file} is not strictly after ${previous}`);
    previous = v;
  }
}
assertManifestValid();

/** The directory `supabase/migrations` must contain exactly the reviewed file names — nothing more, nothing less. */
export function assertLocalMigrationFiles(entries: readonly string[]): void {
  const reviewed = new Set(REVIEWED_MIGRATION_FILES);
  const byVersion = new Map(REVIEWED_MIGRATION_FILES.map((f) => [versionOf(f), f]));
  for (const entry of entries) {
    if (reviewed.has(entry)) continue;
    const sameVersion = byVersion.get(versionOf(entry));
    if (sameVersion) fail(`supabase/migrations/${entry} has the version of the reviewed ${sameVersion} but a different file name`);
    fail(`supabase/migrations/${entry} is not a reviewed migration file`);
  }
  const present = new Set(entries);
  for (const file of REVIEWED_MIGRATION_FILES) if (!present.has(file)) fail(`reviewed migration ${file} is missing in supabase/migrations`);
}

export type VpsMigrationPlan =
  /** Ledger empty and the database has no application objects: apply the whole reviewed set, in order. */
  | { mode: 'bootstrap'; files: string[] }
  /** Ledger is an exact prefix of the manifest: apply the rest, in order. */
  | { mode: 'apply'; files: string[] }
  /** Everything is applied. */
  | { mode: 'skip'; files: [] };

export interface VpsDatabaseState {
  /** Versions in `supabase_migrations.schema_migrations`, in the order the database returned them (sorted by the caller or not). */
  appliedVersions: readonly string[];
  /** True when `public` holds no tables/functions/types of the application (only the Supabase system objects exist). */
  publicSchemaEmpty: boolean;
}

/**
 * Decides what to apply to the VPS database. Fail-closed:
 *   * an empty ledger is accepted ONLY on a database whose `public` schema is empty (bootstrap of the new database); an
 *     empty ledger on a database that already has application objects means "unknown state" and stops;
 *   * a non-empty ledger must be an exact, gap-free prefix of the reviewed manifest (no unknown, duplicate, out-of-order
 *     or skipped version) — otherwise the database is not the one this repository describes.
 */
export function planVpsMigrations(state: VpsDatabaseState): VpsMigrationPlan {
  const applied = [...state.appliedVersions];
  for (const v of applied) if (!VERSION.test(v)) fail(`ledger contains an invalid version "${v}"`);
  if (new Set(applied).size !== applied.length) fail('ledger lists a version twice');
  const sorted = [...applied].sort();

  if (sorted.length === 0) {
    if (!state.publicSchemaEmpty) {
      fail('the ledger is empty but the public schema already holds objects: this is not a new empty database, stopping');
    }
    return { mode: 'bootstrap', files: [...REVIEWED_MIGRATION_FILES] };
  }

  for (const [i, v] of sorted.entries()) {
    const expected = REVIEWED_MIGRATIONS[i];
    if (expected === undefined) fail(`ledger version ${v} is not in the reviewed manifest (unknown migration)`);
    if (v !== expected) {
      if (!REVIEWED_MIGRATIONS.includes(v)) fail(`ledger version ${v} is not in the reviewed manifest (unknown migration)`);
      fail(`ledger has ${v} but ${expected} is missing before it (history has a gap)`);
    }
  }
  const pending = REVIEWED_MIGRATION_FILES.slice(sorted.length);
  return pending.length === 0 ? { mode: 'skip', files: [] } : { mode: 'apply', files: [...pending] };
}
