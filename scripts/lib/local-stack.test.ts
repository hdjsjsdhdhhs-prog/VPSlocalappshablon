import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLocalStack, publishesDbPort } from './local-stack.ts';

describe('parseLocalStack', () => {
  it('reads the project config of this repository', () => {
    const s = parseLocalStack(readFileSync('supabase/config.toml', 'utf8'));
    // VPS copy: its own project_id and its own port range (544xx). The original project uses its own id
    // and 543xx; the two must never share a Docker project name, container, volume or port.
    expect(s.projectId).toBe('vpslocalappshablon');
    expect(s).toMatchObject({ apiPort: 54421, dbPort: 54422, mailPort: 54424, dbContainer: 'supabase_db_vpslocalappshablon' });
    expect(s.edgeRuntimeContainer).toBe('supabase_edge_runtime_vpslocalappshablon');
    expect(s.projectId).not.toBe(['tma-shop-', 'showcase'].join(''));
    expect([s.apiPort, s.dbPort, s.mailPort].every((p) => p >= 54400 && p < 54500)).toBe(true);
  });

  it('derives container names and ports of an isolated copy', () => {
    const s = parseLocalStack(
      ['project_id = "tma-iso-x" # comment', '[api]', 'port = 64321', '[db]', 'port = 64322', 'shadow_port = 64320', '[local_smtp]', 'port = 64324', '[studio]', 'port = 64323'].join('\n'),
    );
    expect(s).toMatchObject({ projectId: 'tma-iso-x', apiPort: 64321, dbPort: 64322, mailPort: 64324, dbContainer: 'supabase_db_tma-iso-x', mailUrl: 'http://127.0.0.1:64324' });
  });

  it('refuses a config without project_id or ports', () => {
    expect(() => parseLocalStack('[api]\nport = 1')).toThrow(/project_id/);
    expect(() => parseLocalStack('project_id = "x"\n[api]\nport = 1')).toThrow(/\[db\]/);
    expect(() => parseLocalStack('project_id = "x"\n[api]\nport = 1\n[db]\nport = 2')).toThrow(/local_smtp/);
    // Older configs name the mail server section [inbucket].
    expect(parseLocalStack('project_id = "x"\n[api]\nport = 1\n[db]\nport = 2\n[inbucket]\nport = 3').mailPort).toBe(3);
  });

  it('matches only the exact published DB port', () => {
    expect(publishesDbPort('0.0.0.0:54322\n[::]:54322', 54322)).toBe(true);
    expect(publishesDbPort('0.0.0.0:64322', 54322)).toBe(false);
    expect(publishesDbPort('0.0.0.0:543220', 54322)).toBe(false);
  });
});
