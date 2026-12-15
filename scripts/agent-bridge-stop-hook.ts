// Claude Code `Stop` hook (registered in .claude/settings.json). Runs every time an agent is about to end its turn.
// Session with a bridge role (EXECUTOR/ORCHESTRATOR in its first message) and the turn is not the owner's: the stop is refused
// and the agent is told to call `pnpm bridge:wait`. Any other session, STOP/DONE/escalate, or an internal error: stop is allowed.
// Read-only for the project: the only thing it writes is a small counter file in the OS temp directory.
// Role can be forced with the AGENT_BRIDGE_ROLE=executor|orchestrator environment variable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Role, currentAction, readProgress } from './lib/agent-bridge.ts';
import { type HookState, decideStop, detectRole, userTexts } from './lib/agent-bridge-hook.ts';

interface HookInput {
  session_id?: string;
  transcript_path?: string;
}

function readStdin(): HookInput {
  try {
    return JSON.parse(readFileSync(0, 'utf8')) as HookInput;
  } catch {
    return {};
  }
}

function main() {
  const input = readStdin();
  const forced = process.env.AGENT_BRIDGE_ROLE;
  let role: Role | null = forced === 'executor' || forced === 'orchestrator' ? forced : null;
  if (!role && input.transcript_path && existsSync(input.transcript_path)) {
    role = detectRole(userTexts(readFileSync(input.transcript_path, 'utf8')));
  }
  if (!role) return; // not a bridge session

  const { action } = currentAction();
  const dir = join(tmpdir(), 'agent-bridge-hook');
  const stateFile = join(dir, `${(input.session_id ?? 'unknown').replace(/[^\w-]/g, '_')}.json`);
  let prev: HookState | null;
  try {
    prev = JSON.parse(readFileSync(stateFile, 'utf8')) as HookState;
  } catch {
    prev = null;
  }
  const decision = decideStop({ role, action, progress: action.turn === 'executor' ? readProgress() : null, prev, now: Date.now() });
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(stateFile, JSON.stringify(decision.state));
  } catch {
    // counters are best effort: without them the refusal is still issued (the cap then simply never triggers)
  }
  if (decision.block) console.log(JSON.stringify({ decision: 'block', reason: decision.reason }));
}

try {
  main();
} catch {
  // a broken hook must never trap a session: allow the stop
}
