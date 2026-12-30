export type CompletionShell = 'bash' | 'zsh' | 'fish';
const supported = ['bash', 'zsh', 'fish'] as const;

/** Emits completion scripts backed by the live command registry. */
export function createShellCompletion(shell: string): string {
  if (!supported.includes(shell as CompletionShell)) throw new TypeError(`Shell tidak didukung. Pilih: ${supported.join(', ')}.`);
  if (shell === 'bash') return `_quora_complete() {
  local current
  current="\${COMP_WORDS[COMP_CWORD]}"
  local commands
  commands="$(quora command:list --names 2>/dev/null)"
  COMPREPLY=( $(compgen -W "$commands" -- "$current") )
}
complete -F _quora_complete quora
`;
  if (shell === 'zsh') return `#compdef quora
_arguments '1:command:(( \${(f)"$(quora command:list --names 2>/dev/null)"} ))'
`;
  return `complete -c quora -f -a '(quora command:list --names 2>/dev/null)'\n`;
}
export const completionShells = supported;