import type { AIProvider } from './aiProvider.js';

export interface DependencyStatus {
  name: 'gh' | AIProvider;
  installed: boolean;
  authenticated?: boolean;
  version?: string;
  problem: 'missing' | 'unauthenticated' | 'check-failed' | null;
  hint?: string;
  command?: string;
}

export interface HealthReport {
  ok: boolean;
  dependencies: DependencyStatus[];
}
