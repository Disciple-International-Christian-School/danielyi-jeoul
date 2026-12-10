export const computerLoginId = 'comroom';

export function usesComputerIdentity(loginId: string, displayName: string): boolean {
  const id = loginId.trim().toLowerCase();
  const name = displayName.replace(/\s+/g, '');
  return id === computerLoginId || id === 'computer-monitor' || name === '컴감' || name === '컴퓨터감독';
}
