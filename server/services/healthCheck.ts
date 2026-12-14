import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DependencyStatus, HealthReport } from '../../shared/health.js';

const execFileAsync = promisify(execFile);

const probeOptions = { encoding: 'utf8' as const, timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true };

async function probeGH(): Promise<DependencyStatus> {
  let version: string | undefined;
  try {
    const { stdout } = await execFileAsync('gh', ['--version'], probeOptions);
    version = stdout.split('\n')[0].trim();
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return {
      name: 'gh', installed: !missing, problem: missing ? 'missing' : 'check-failed',
      hint: missing ? 'Install GitHub CLI, then sign in to open your first PR.' : 'Check that GitHub CLI runs in your terminal, then check again.',
      command: missing ? 'gh auth login --hostname github.com' : 'gh --version',
    };
  }

  try {
    await execFileAsync('gh', ['auth', 'status', '--hostname', 'github.com'], probeOptions);
    return { name: 'gh', installed: true, authenticated: true, version, problem: null };
  } catch (error) {
    const signedOut = (error as { code?: unknown }).code === 1;
    return {
      name: 'gh', installed: true, authenticated: signedOut ? false : undefined, version,
      problem: signedOut ? 'unauthenticated' : 'check-failed',
      hint: signedOut
        ? 'Sign in to GitHub in your terminal, then check again.'
        : 'Could not verify GitHub access. Check your connection and try again.',
      command: signedOut ? 'gh auth login --hostname github.com' : 'gh auth status --hostname github.com',
    };
  }
}

async function probeClaude(name: 'claude' | 'codex' | 'gemini' = 'claude'): Promise<DependencyStatus> {
  try {
    const { stdout } = await execFileAsync(name, ['--version'], { encoding: 'utf8', timeout: 10_000 });
    return {
      name,
      installed: true,
      version: stdout.trim(),
      problem: null,
    };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      return {
        name,
        installed: false,
        problem: 'missing',
        hint: `Open Connect AI for ${name} installation and sign-in instructions.`,
      };
    }
    return {
      name,
      installed: false,
      problem: 'missing',
      hint: `claude failed to run: ${e.message}`,
    };
  }
}

/**
 * Probe both external CLIs the app depends on. Cached in memory for 30s so the
 * UI banner can re-poll cheaply (e.g. after the user installs gh in another
 * terminal and wants to confirm).
 */
let cached: { report: HealthReport; at: number } | null = null;
const CACHE_TTL_MS = 30_000;

export async function checkHealth(force = false): Promise<HealthReport> {
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.report;
  }
  const [gh, ...providers] = await Promise.all([probeGH(), probeClaude(), probeClaude('codex'), probeClaude('gemini')]);
  const report: HealthReport = {
    ok: gh.problem === null && providers.some((p) => p.installed),
    dependencies: [gh, ...providers],
  };
  cached = { report, at: Date.now() };
  return report;
}
