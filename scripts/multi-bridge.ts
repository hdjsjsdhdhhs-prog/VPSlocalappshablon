// pnpm mbridge:status --role lead|worker|verifier|scout [--lane <id>] [--json]
//   Whose turn it is in agent-bridge-multi/. Exit 0: your turn. 3: not your turn. 4: the human must decide (STOP / DONE / escalate / old bridge open).
// pnpm mbridge:wait --role ... [--lane <id>] [--timeout <sec, default 540>] [--interval <sec, default 5>]
//   Polls until it is your turn (0), the human is needed (4) or the timeout passes (3: call it again).
// pnpm mbridge:board [--json]            all tasks: phase, who holds them, what blocks them, lane pulses (LEAD's dashboard)
// pnpm mbridge:audit [--json]            files changed since the baseline that no open task claims (exit 1 = violations)
// pnpm mbridge:baseline [--force]        LEAD: take / refresh the baseline after accepting a task
// Read-only for the mailbox, Git and the VPS; the baseline is written inside .git.
import { fail, hasFlag, log, parseArgs, run } from './lib/cli.ts';
import { classifyChanges, decide, diffSnapshots, formatBoard, formatDecision, formatNextStep, formatPulse, isRole, matchesGlob, readPulses, readWorld, refreshBaseline, type Decision, type Role } from './lib/multi-bridge.ts';
import { legacyBridgeOpen, legacyMessage, loadBaseline, saveBaseline, snapshotTree } from './lib/multi-bridge-io.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const exitCodeOf = (d: Decision) => (d.turn === 'go' ? 0 : d.turn === 'human' ? 4 : 3);

async function snapshot(role: Role, lane: string | null, json: boolean): Promise<number> {
  const legacy = await legacyBridgeOpen();
  if (legacy) {
    if (json) console.log(JSON.stringify({ role, lane, turn: 'human', reason: `старый мост открыт: ${legacy}` }));
    else console.log(legacyMessage(legacy));
    return 4;
  }
  const world = readWorld();
  const d = decide(role, lane, world);
  if (json) {
    console.log(JSON.stringify({ ...d, ignored: world.ignored, pulses: readPulses() }));
    return exitCodeOf(d);
  }
  console.log(formatDecision(d));
  if (role === 'lead' && d.turn !== 'human') {
    console.log('доска:');
    console.log(formatBoard(world, readPulses()));
  } else if (role === 'worker' && d.turn === 'wait') {
    const others = readPulses().filter((p) => p.lane !== lane);
    if (others.length) console.log(['пульсы других сессий:', ...others.map(formatPulse)].join('\n'));
  }
  for (const i of world.ignored) log.warn(`проигнорирован: ${i}`);
  console.log(formatNextStep(d));
  return exitCodeOf(d);
}

run(async () => {
  const command = process.argv[2];
  const args = parseArgs();
  const json = hasFlag(args, 'json');

  if (command === 'board') {
    const world = readWorld();
    if (json) console.log(JSON.stringify({ entries: world.entries.map((e) => ({ id: e.thread.id, lane: e.thread.lane, phase: e.phase, outcome: e.outcome ?? null, runnable: e.runnable, blockedBy: e.blockedBy, waitingFor: e.waitingFor, problems: e.problems })), pulses: readPulses() }));
    else console.log(formatBoard(world, readPulses()));
    return 0;
  }

  if (command === 'audit' || command === 'baseline') {
    const world = readWorld();
    const cur = snapshotTree();
    const base = loadBaseline();
    if (command === 'baseline' && !base) {
      saveBaseline(cur);
      log.ok(`baseline создан: ${cur.size} путей, которые на сейчас отличаются от HEAD (это «до»)`);
      return 0;
    }
    if (!base) fail('baseline ещё не создан: lead выполняет `pnpm mbridge:baseline` до первых задач');
    const result = classifyChanges(diffSnapshots(base, cur), world.entries);
    if (command === 'audit') {
      if (json) console.log(JSON.stringify(result));
      else {
        for (const [p, ids] of Object.entries(result.covered)) console.log(`  ${p} ← задача ${ids.join(', ')}`);
        for (const p of result.violations) log.err(`никем не заявлено: ${p}`);
        console.log(result.violations.length ? `НАРУШЕНИЯ: ${result.violations.length} (правки вне touches открытых задач)` : `чисто: ${Object.keys(result.covered).length} изменённых файлов, все заявлены открытыми задачами`);
      }
      return result.violations.length ? 1 : 0;
    }
    if (result.violations.length && !hasFlag(args, 'force')) {
      for (const p of result.violations) log.err(`никем не заявлено: ${p}`);
      console.log('baseline не обновлён: сначала разберитесь с правками вне touches (или --force, если они ваши и верные).');
      return 1;
    }
    const open = world.entries.filter((e) => e.phase !== 'closed');
    const claimed = (p: string) => open.some((e) => e.thread.touches.some((g) => matchesGlob(g, p)));
    saveBaseline(refreshBaseline(base, cur, claimed));
    log.ok('baseline обновлён: принятые изменения учтены, правки открытых задач остались видимыми');
    return 0;
  }

  if (command !== 'status' && command !== 'wait') fail('Команда: status | wait | board | audit | baseline');
  const role = args.flags.role;
  if (!isRole(role)) fail('Укажите --role lead|worker|verifier|scout');
  const lane = typeof args.flags.lane === 'string' ? args.flags.lane : null;
  if (role === 'worker' && !lane) fail('Для worker нужен --lane <id> (список — agent-bridge-multi/LANES.json)');
  if (command === 'status') return snapshot(role, lane, json);

  const timeout = Number(args.flags.timeout ?? 540);
  const interval = Number(args.flags.interval ?? 5);
  if (!(timeout > 0) || !(interval > 0)) fail('--timeout и --interval — положительные числа секунд');
  const deadline = Date.now() + timeout * 1000;
  for (;;) {
    const legacy = await legacyBridgeOpen();
    const turn = legacy ? 'human' : decide(role, lane, readWorld()).turn;
    if (turn !== 'wait') return snapshot(role, lane, json);
    if (Date.now() >= deadline) {
      await snapshot(role, lane, json);
      return 3;
    }
    await sleep(interval * 1000);
  }
});
