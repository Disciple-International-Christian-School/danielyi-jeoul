export const computerLoginId = 'computer-monitor';

export function usesComputerIdentity(loginId: string, displayName: string): boolean {
  const id = loginId.trim().toLowerCase();
  const name = displayName.replace(/\s+/g, '');
  return id === computerLoginId || id === 'comroom' || name === '컴감' || name === '컴퓨터감독';
}
