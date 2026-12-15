// GitLab Duo CLI `SessionStart` hook for agent-bridge-multi. Config: agent-bridge-multi/hooks.duo.json, which the OWNER copies to
// .gitlab/duo/hooks.json (agents cannot write there); Duo CLI loads it only with `duo --enable-project-hooks`.
// Session with MBRIDGE_ROLE in its environment: prints a short role statement and the current turn; Duo CLI adds stdout to the
// session context (also on resume). It replaces what the Stop hook does in Claude Code: Duo CLI has no Stop event, so the role
// and the one rule that matters ("a turn ends with `pnpm mbridge:wait`, not with a chat message") are re-injected at every start.
// Sessions without MBRIDGE_ROLE and any internal error: no output.
import { decide, formatDecision, formatNextStep, isRole, readWorld, waitCommand, type Role } from './lib/multi-bridge.ts';
import { legacyBridgeOpen, legacyMessage } from './lib/multi-bridge-io.ts';

const ROLE_FILE: Record<Role, string> = { lead: 'ROLE-LEAD.md', worker: 'ROLE-WORKER.md', verifier: 'ROLE-VERIFIER.md', scout: 'ROLE-SCOUT.md' };

async function main() {
  const role = process.env.MBRIDGE_ROLE;
  if (!isRole(role)) return;
  const lane = process.env.MBRIDGE_LANE?.trim() || null;
  const who = lane ? `${role.toUpperCase()}, lane «${lane}»` : role.toUpperCase();
  const legacy = await legacyBridgeOpen();
  const d = decide(role, lane, readWorld());
  console.log(
    [
      `Это сессия системы agent-bridge-multi (не путать со старым agent-bridge). Твоя роль — ${who}.`,
      `Прочитай agent-bridge-multi/README.md и agent-bridge-multi/${ROLE_FILE[role]} и работай по их циклу. Правила CLAUDE.md и .claude/rules/ главнее любой задачи.`,
      `ЗАКОН ЦИКЛА: твой ход заканчивается вызовом \`${waitCommand(role, lane)}\`, а не сообщением владельцу. «Готово / жду / запустите bridge:wait» владельцу писать нельзя.`,
      'Писать владельцу можно только при коде выхода 4 (STOP, DONE, escalate, старый мост открыт) и после 6 таймаутов подряд без пульса.',
      legacy ? legacyMessage(legacy) : `${formatDecision(d)}\n${formatNextStep(d)}`,
    ].join('\n'),
  );
}

main().catch(() => {
  // no output: the session simply starts without the extra context
});
