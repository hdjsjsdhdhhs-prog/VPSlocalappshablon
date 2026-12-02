// pnpm bridge:status --role executor|orchestrator [--json]
//   Prints whose turn it is in agent-bridge/. Exit 0: it is your turn. 3: not your turn. 4: the human must decide.
// pnpm bridge:wait --role executor|orchestrator [--timeout <sec, default 540>] [--interval <sec, default 5>]
//   Polls until it is your turn (exit 0), the human is needed (exit 4) or the timeout passes (exit 3: call it again).
// Read-only: it never writes to the mailbox, Git or the VPS.
import { type Role, doneRequested, formatAction, formatProgress, nextAction, readProgress, scanBridge, stopRequested } from './lib/agent-bridge.ts';
import { fail, hasFlag, log, parseArgs, run } from './lib/cli.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function snapshot(role: Role, json: boolean) {
  const { threads, ignored } = scanBridge();
  const action = stopRequested()
    ? { turn: 'human' as const, taskId: null, read: [], write: null, reason: 'Владелец создал agent-bridge/STOP: остановиться и сообщить ему.' }
    : doneRequested()
      ? { turn: 'human' as const, taskId: null, read: [], write: null, reason: 'Все цели выполнены (agent-bridge/DONE): orchestrator выдаёт владельцу итог и очередь «нужно от вас», executor останавливается.' }
      : nextAction(threads);
  // The executor's running notes never change the turn; they are shown to the orchestrator that waits for the executor
  // ("is it silent or busy?") and to a restarted executor session ("what did my previous session already do?").
  const progress = action.turn === 'executor' ? readProgress() : null;
  if (json) console.log(JSON.stringify({ role, ...action, ignored, progress }));
  else {
    console.log(formatAction(action, role));
    if (progress) console.log(formatProgress(progress, role === 'executor'));
    for (const i of ignored) log.warn(`проигнорирован: ${i}`);
  }
  return action.turn === role ? 0 : action.turn === 'human' ? 4 : 3;
}

run(async () => {
  const command = process.argv[2];
  const args = parseArgs();
  const role = args.flags.role;
  if (role !== 'executor' && role !== 'orchestrator') fail('Укажите --role executor|orchestrator');
  const json = hasFlag(args, 'json');
  if (command === 'status') return snapshot(role, json);
  if (command !== 'wait') fail('Команда: status | wait');
  const timeout = Number(args.flags.timeout ?? 540);
  const interval = Number(args.flags.interval ?? 5);
  if (!(timeout > 0) || !(interval > 0)) fail('--timeout и --interval — положительные числа секунд');
  const deadline = Date.now() + timeout * 1000;
  for (;;) {
    const turn = stopRequested() || doneRequested() ? 'human' : nextAction(scanBridge().threads).turn;
    if (turn === role || turn === 'human') return snapshot(role, json);
    if (Date.now() >= deadline) {
      snapshot(role, json);
      return 3;
    }
    await sleep(interval * 1000);
  }
});
