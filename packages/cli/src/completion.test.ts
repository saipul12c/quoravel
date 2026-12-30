import { describe, expect, it } from 'vitest';
import { completionShells, createShellCompletion } from './completion.js';

describe('CLI shell completion', () => {
  it('supports Bash, Zsh and Fish scripts', () => {
    expect(completionShells).toEqual(['bash', 'zsh', 'fish']);
    expect(createShellCompletion('bash')).toContain('complete -F _quora_complete quora');
    expect(createShellCompletion('zsh')).toContain('#compdef quora');
    expect(createShellCompletion('fish')).toContain('complete -c quora');
  });
  it('discovers commands from the live registry', () => {
    for (const shell of completionShells) expect(createShellCompletion(shell)).toContain('quora command:list --names');
  });
  it('rejects unsupported shells', () => {
    expect(() => createShellCompletion('powershell')).toThrow('Shell tidak didukung');
  });
});