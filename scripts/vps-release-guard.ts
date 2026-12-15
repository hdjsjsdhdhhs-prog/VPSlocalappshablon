// Guards used by infra/scripts/release.sh before anything leaves this machine (rules: scripts/lib/vps-release.ts).
//
//   tsx scripts/vps-release-guard.ts target <https://app.domain> <https://api.domain>
//     → exits non-zero unless both are distinct public https domains of the VPS (never hosted Supabase, Pages, localhost,
//       a Docker-internal name or the original production project).
//   tsx scripts/vps-release-guard.ts bundle <dist-dir> <https://api.domain>
//     → exits non-zero unless the built frontend points at that API and at no hosted Supabase project.
import { assertDistTargetsVps, assertVpsReleaseTarget } from './lib/vps-release.ts';

const USAGE = 'Usage: vps-release-guard.ts target <app-url> <api-url> | bundle <dist-dir> <api-url>';
const [command, a, b, ...rest] = process.argv.slice(2);

try {
  if (rest.length > 0) throw new Error(USAGE);
  if (command === 'target' && a && b) {
    const t = assertVpsReleaseTarget({ appUrl: a, apiUrl: b });
    console.log(`OK  target: app ${t.app}, api ${t.api}`);
  } else if (command === 'bundle' && a && b) {
    const n = assertDistTargetsVps(a, b);
    console.log(`OK  bundle: ${n} file(s) target ${b} and no hosted Supabase project`);
  } else {
    throw new Error(USAGE);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
