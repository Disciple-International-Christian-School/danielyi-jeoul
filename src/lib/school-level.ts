export const SCHOOL_LEVELS = [
  { id: 'ELEMENTARY', label: '초등', grades: [1, 2, 3, 4, 5, 6] },
  { id: 'MIDDLE', label: '중등', grades: [7, 8, 9] },
  { id: 'HIGH', label: '고등', grades: [10, 11, 12] },
] as const;

export function schoolLevelForGrade(grade: number) {
  return SCHOOL_LEVELS.find(level => level.grades.some(value => value === grade));
}
