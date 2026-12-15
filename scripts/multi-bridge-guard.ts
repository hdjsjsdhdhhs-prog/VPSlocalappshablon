// GitLab Duo CLI `PreToolUse` hook for agent-bridge-multi. Config: agent-bridge-multi/hooks.duo.json, which the OWNER copies to
// .gitlab/duo/hooks.json (agents cannot write there); Duo CLI loads it only with `duo --enable-project-hooks`.
// Session with MBRIDGE_ROLE (and MBRIDGE_LANE for a worker) in its environment: edit_file / create_file_with_contents / mkdir are
// allowed only inside the paths the role may write (the touches of the lane's runnable task, its report and pulse; LEAD's mailbox
// folders; ...). Anything else is refused with a reason the agent reads. Sessions without MBRIDGE_ROLE, other tools and any internal
// error: no output and exit 0, i.e. Duo CLI behaves as if the hook did not exist (it never auto-approves anything).
// Shell commands (run_command) cannot be fenced this way: the role files forbid writing through them, `pnpm mbridge:audit` finds it.
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { checkWrite, isRole, readWorld } from './lib/multi-bridge.ts';
import { REPO_ROOT } from './lib/multi-bridge-io.ts';

interface HookInput {
  cwd?: string;
  tool_name?: string;
  tool_input?: { file_path?: unknown; directory_path?: unknown };
}

function main() {
  const role = process.env.MBRIDGE_ROLE;
  if (!isRole(role)) return;
  const lane = process.env.MBRIDGE_LANE?.trim() || null;
  let input: HookInput;
  try {
    input = JSON.parse(readFileSync(0, 'utf8')) as HookInput;
  } catch {
    return;
  }
  const isDir = typeof input.tool_input?.directory_path === 'string';
  const raw = isDir ? input.tool_input!.directory_path : input.tool_input?.file_path;
  if (typeof raw !== 'string' || raw.trim() === '') return;
  const abs = isAbsolute(raw) ? raw : resolve(typeof input.cwd === 'string' ? input.cwd : process.cwd(), raw);
  // mkdir creates a folder: judge it as if a file were created inside, so `dir/**` touches allow it.
  const rel = `${relative(REPO_ROOT, abs).replaceAll('\\', '/')}${isDir ? '/_' : ''}`;
  const verdict = checkWrite(rel, role, lane, readWorld().entries);
  if (verdict.allow) return;
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: verdict.reason } }));
}

try {
  main();
} catch {
  // a broken hook must never trap a session: allow
}
