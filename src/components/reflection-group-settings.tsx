import { useState, type FormEvent } from 'react';
import { reflectionGrades, useSaveReflectionGroups, type ReflectionGroupSettings } from '@/lib/reflection-groups';

export function ReflectionGroupSettingsForm({ settings, onClose, onSave }: {
  settings: ReflectionGroupSettings;
  onClose: () => void;
  onSave: () => void;
}) {
  const [groupCount, setGroupCount] = useState(settings.groups.length);
  const [names, setNames] = useState(() => Array.from({ length: 5 }, (_, i) => settings.groups[i]?.name ?? `그룹 ${i + 1}`));
  const [assignments, setAssignments] = useState(() =>
    reflectionGrades.map(grade => settings.groups.findIndex(group => group.grades.includes(grade))));
  const [error, setError] = useState('');
  const save = useSaveReflectionGroups();
  const activeNames = names.slice(0, groupCount);
  const unassigned = reflectionGrades.filter((_, i) => assignments[i] < 0 || assignments[i] >= groupCount);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const groups = activeNames.map((name, groupIndex) => ({
      name: name.trim(),
      grades: reflectionGrades.filter((_, gradeIndex) => assignments[gradeIndex] === groupIndex),
    }));
    if (groups.some(group => !group.name)) return setError('모든 그룹의 이름을 입력해 주세요.');
    if (new Set(groups.map(group => group.name.toLowerCase())).size !== groups.length) {
      return setError('그룹 이름을 서로 다르게 입력해 주세요.');
    }
    if (unassigned.length) return setError('1~12학년을 모두 배정해 주세요.');
    if (groups.some(group => group.grades.length === 0)) return setError('모든 그룹에 학년을 하나 이상 배정해 주세요.');
    setError('');
    save.mutate({ revision: settings.revision, groups }, { onSuccess: onSave });
  }

  return <form id="reflection-group-settings" className="reflection-group-settings" onSubmit={submit}
    aria-labelledby="reflection-group-settings-title">
    <fieldset disabled={save.isPending}>
      <legend id="reflection-group-settings-title">반성문 그룹 설정</legend>
      <div className="field reflection-group-count">
        <label htmlFor="reflection-group-count">그룹 수</label>
        <select id="reflection-group-count" className="select" value={groupCount}
          onChange={event => { setGroupCount(Number(event.target.value)); setError(''); }}>
          {[3, 4, 5].map(count => <option key={count} value={count}>{count}개</option>)}
        </select>
      </div>
      <div className="reflection-group-fields">
        {activeNames.map((name, index) => <div className="field" key={index}>
          <label htmlFor={'reflection-group-name-' + index}>그룹 {index + 1} 이름</label>
          <input id={'reflection-group-name-' + index} className="input" value={name} maxLength={30}
            onChange={event => {
              const newName = event.target.value;
              setNames(current => current.map((value, i) => i === index ? newName : value));
              setError('');
            }} />
        </div>)}
      </div>
      <div className="reflection-group-fields">
        {reflectionGrades.map((grade, index) => <div className="field" key={grade}>
          <label htmlFor={'reflection-group-grade-' + grade}>{grade}학년</label>
          <select id={'reflection-group-grade-' + grade} className="select"
            value={assignments[index] >= 0 && assignments[index] < groupCount ? assignments[index] : ''}
            onChange={event => {
              const groupIndex = event.target.value === '' ? -1 : Number(event.target.value);
              setAssignments(current => current.map((value, i) => i === index ? groupIndex : value));
              setError('');
            }}>
            <option value="">그룹 선택</option>
            {activeNames.map((name, i) => <option key={i} value={i}>{name.trim() || `그룹 ${i + 1}`}</option>)}
          </select>
        </div>)}
      </div>
      {unassigned.length > 0 && <p className="muted">미배정 학년 · {unassigned.map(grade => grade + '학년').join(', ')}</p>}
      {(error || save.error) && <p role="alert" className="danger-text">{error || save.error?.message}</p>}
      <div className="filter-bar">
        <button type="submit" className="btn btn-primary">{save.isPending ? '저장 중' : '그룹 설정 저장'}</button>
        <button type="button" className="btn btn-outline" onClick={onClose}>취소</button>
      </div>
    </fieldset>
  </form>;
}
