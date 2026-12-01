// Static reading of the CI compose files (infra/supabase/docker-compose.yml + infra/ci/docker-compose.ci.yml), used by
// ci-stack.test.ts to prove the CPU/RAM budget of the isolated CI stack without Docker. The two files are flat on purpose
// (`services:` -> `<name>:` at 2 spaces -> scalar properties at 4 spaces), so a small indentation reader is enough; anything it
// does not understand (a budget value it cannot parse) throws instead of being skipped.

export type ServiceProps = Record<string, string>;
export type Services = Record<string, ServiceProps>;

const DEFAULT_OF_VARIABLE = /^"?\$\{[A-Za-z0-9_]+:-([^}]*)\}"?$/;

/** Scalar properties of every service (indent 4). `${VAR:-default}` is resolved to its default, comments are dropped. */
export function parseServices(yaml: string): Services {
  const out: Services = {};
  let inServices = false;
  let current: string | null = null;
  for (const raw of yaml.replaceAll('\r', '').split('\n')) {
    if (/^\s*(#.*)?$/.test(raw)) continue;
    if (/^\S/.test(raw)) {
      inServices = /^services:\s*$/.test(raw);
      current = null;
      continue;
    }
    if (!inServices) continue;
    const service = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(raw);
    if (service?.[1]) {
      current = service[1];
      out[current] = {};
      continue;
    }
    const prop = /^ {4}([A-Za-z0-9_]+):\s*(.*?)\s*$/.exec(raw);
    const target = current === null ? undefined : out[current];
    if (prop?.[1] && target) {
      let value = (prop[2] ?? '').replace(/\s+#.*$/, '');
      const fallback = DEFAULT_OF_VARIABLE.exec(value);
      if (fallback?.[1] !== undefined) value = fallback[1];
      target[prop[1]] = value;
    }
  }
  return out;
}

/**
 * Scalar entries of a nested block of one service: `services:` -> `<service>:` (2 spaces) -> `<key>:` (4 spaces) -> entries (6 spaces),
 * e.g. a healthcheck. Inline lists such as `test: [...]` are returned as the raw text. A missing block is an error.
 */
export function nestedOf(yaml: string, service: string, key: string): Record<string, string> {
  const out: Record<string, string> = {};
  let inServices = false;
  let inService = false;
  let inBlock = false;
  let found = false;
  for (const raw of yaml.replaceAll('\r', '').split('\n')) {
    if (/^\s*(#.*)?$/.test(raw)) continue;
    if (/^\S/.test(raw)) {
      inServices = /^services:\s*$/.test(raw);
      inService = false;
      inBlock = false;
      continue;
    }
    if (!inServices) continue;
    const svc = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(raw);
    if (svc?.[1]) {
      inService = svc[1] === service;
      inBlock = false;
      continue;
    }
    if (!inService) continue;
    if (/^ {4}\S/.test(raw)) {
      inBlock = new RegExp(`^ {4}${key}:\\s*$`).test(raw);
      found ||= inBlock;
      continue;
    }
    const entry = /^ {6}([A-Za-z0-9_]+):\s*(.*?)\s*$/.exec(raw);
    if (inBlock && entry?.[1]) out[entry[1]] = (entry[2] ?? '').startsWith('[') ? (entry[2] ?? '') : (entry[2] ?? '').replace(/\s+#.*$/, '');
  }
  if (!found) throw new Error(`service ${service} has no ${key} block`);
  return out;
}

/** `30s`, `3m`, `1m30s`, `180` (seconds) -> seconds. */
export function parseSeconds(value: string): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+(?:\.\d+)?)s)?$/.exec(value.trim());
  if (!m || value.trim() === '') {
    if (/^\d+$/.test(value.trim())) return Number(value.trim());
    throw new Error(`unsupported duration: ${value}`);
  }
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The properties of one service; a missing service is an error, never an empty budget. */
export function serviceOf(services: Services, name: string): ServiceProps {
  const props = services[name];
  if (!props) throw new Error(`service ${name} is not defined`);
  return props;
}

/** Compose merge for scalars: a property of the override replaces the one of the base; new services are added. */
export function mergeServices(base: Services, override: Services): Services {
  const out: Services = {};
  for (const [name, props] of Object.entries(base)) out[name] = { ...props };
  for (const [name, props] of Object.entries(override)) out[name] = { ...(out[name] ?? {}), ...props };
  return out;
}

/** `["a", "b"]` -> ['a', 'b'] (inline lists only). */
export function parseProfiles(value: string | undefined): string[] {
  if (value === undefined) return [];
  const m = /^\[(.*)\]$/.exec(value.trim());
  if (m?.[1] === undefined) throw new Error(`unsupported profiles value: ${value}`);
  return m[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
}

/** Services a `docker compose --profile <enabled...> up` can start: no profile, or at least one enabled profile. */
export function runnableServices(services: Services, enabledProfiles: string[]): string[] {
  return Object.entries(services)
    .filter(([, props]) => {
      const profiles = parseProfiles(props.profiles);
      return profiles.length === 0 || profiles.some((p) => enabledProfiles.includes(p));
    })
    .map(([name]) => name);
}

/** `1g`, `768m`, `1024k`, `1073741824` -> bytes. */
export function parseBytes(value: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/i.exec(value.trim());
  if (!m) throw new Error(`unsupported size: ${value}`);
  const [, amount = '', suffix = ''] = m;
  const unit = { '': 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[suffix.toLowerCase() as '' | 'k' | 'm' | 'g'];
  return Math.round(Number(amount) * unit);
}

export function cpusOf(props: ServiceProps, name: string): number {
  const v = Number(props.cpus);
  if (!Number.isFinite(v) || v <= 0) throw new Error(`service ${name} has no CPU ceiling (cpus)`);
  return v;
}

/** Sum of the CPU ceilings of the given services (vCPU): the budget is the sum of what runs together, not the largest ceiling. */
export function cpuBudget(services: Services, names: string[]): number {
  return Math.round(names.reduce((sum, n) => sum + cpusOf(serviceOf(services, n), n), 0) * 1000) / 1000;
}

export function memoryBudgetBytes(services: Services, names: string[]): number {
  return names.reduce((sum, n) => {
    const v = serviceOf(services, n).mem_limit;
    if (!v) throw new Error(`service ${n} has no mem_limit`);
    return sum + parseBytes(v);
  }, 0);
}

/** Body of a bash function `name() { ... }` (one-line or multi-line, closing brace in column 0). */
export function extractBashFunction(script: string, name: string): string {
  const lines = script.replaceAll('\r', '').split('\n');
  const start = lines.findIndex((l) => l.startsWith(`${name}() {`));
  if (start < 0) throw new Error(`function ${name} not found`);
  const first = lines[start] ?? '';
  if (/\}\s*$/.test(first) && first.split('{').length === first.split('}').length) return first;
  const end = lines.findIndex((l, i) => i > start && l === '}');
  if (end < 0) throw new Error(`function ${name} is not closed`);
  return lines.slice(start, end + 1).join('\n');
}

/** Text of one `case` branch of ci-stack.sh (from `  <label>)` to the closing `;;`). */
export function extractCaseBranch(script: string, label: string): string {
  const lines = script.replaceAll('\r', '').split('\n');
  const start = lines.findIndex((l) => new RegExp(`^ {2}${label}\\)`).test(l));
  if (start < 0) throw new Error(`case branch ${label} not found`);
  const end = lines.findIndex((l, i) => i >= start && /^ {4};;\s*$/.test(l));
  if (end < 0) throw new Error(`case branch ${label} is not closed`);
  return lines.slice(start, end + 1).join('\n');
}

/** Executable lines only (comments and blank lines removed). */
export function codeLines(text: string): string[] {
  return text
    .replaceAll('\r', '')
    .split('\n')
    .filter((l) => !/^\s*(#.*)?$/.test(l));
}
