import { useRef, useState } from 'react';
import { useCancelPenaltyGroup, usePenaltyGroups, type PenaltyGroup } from '../lib/api';

const kst = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function summary(group: PenaltyGroup) {
  const room = group.homeroom || `G${group.grade} 전체`;
  return `${room} · ${group.size}명 · 각 ${group.points}점`;
}

function receipt(group: PenaltyGroup) {
  return `입력 ${kst.format(new Date(group.created_at))} · 묶음 #${group.id}`;
}

export function PenaltyGroups({ initialDay, saving }: { initialDay: string; saving: boolean }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(initialDay);
  const groups = usePenaltyGroups(day, open);
  const cancel = useCancelPenaltyGroup();
  const busy = useRef(false);

  function confirmGroup(group: PenaltyGroup) {
    if (busy.current || group.blocked || saving || groups.isFetching) return;
    const message = [
      receipt(group), `발생일 ${group.occurred_on} · ${summary(group)}`, group.item,
      '', '이 묶음의 벌점을 모두 취소할까요? 같은 사유의 다른 묶음은 유지됩니다.',
    ].join('\n');
    if (!window.confirm(message)) return;
    busy.current = true;
    cancel.mutate(group, { onSettled: () => { busy.current = false; } });
  }

  return <section className="card card-pad" style={{ marginBottom: 18 }}>
    <button type="button" className="btn" aria-expanded={open} disabled={cancel.isPending}
      onClick={() => {
        if (!open) { setDay(initialDay); cancel.reset(); }
        setOpen(!open);
      }}>
      {open ? '단체 벌점 이력 닫기' : '단체 벌점 이력 · 일괄 취소'}
    </button>
    {open && <>
      <p className="record-meta">내가 입력한 단체 벌점 중 묶음 번호가 있는 기록만 표시합니다. 입력 시각과 발생일을 각각 확인하세요.</p>
      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="penalty-group-day">벌점 발생일</label>
        <input className="input" type="date" id="penalty-group-day" value={day} disabled={cancel.isPending}
          onChange={event => { setDay(event.target.value); cancel.reset(); }} />
        <button className="btn" type="button" disabled={!day || groups.isFetching || cancel.isPending}
          onClick={() => void groups.refetch()}>이력 새로고침</button>
      </div>
      {cancel.isError && <p role="alert">{cancel.error.message}</p>}
      {cancel.isSuccess && <p role="status">묶음 #{cancel.variables.id} · {cancel.data === 0
        ? '이미 취소됐습니다.' : `${cancel.data}명 일괄 취소 완료`}</p>}
      {groups.isFetching && <p role="status">이력 확인 중…</p>}
      {groups.isError ? <p role="alert">{groups.error.message}</p> :
        day && groups.data?.length === 0 ? <p>해당 발생일에 표시할 묶음이 없습니다.</p> :
        groups.data?.map(group => <article key={group.id} className="activity-row" style={{ display: 'block', overflowWrap: 'anywhere' }}>
          <strong>{summary(group)}</strong>
          <div>{group.item}</div>
          <div className="record-meta">발생일 {group.occurred_on}</div>
          <div className="record-meta">{receipt(group)}</div>
          {group.blocked ? <p className="side-note">{group.blocked}</p> :
            <button type="button" className="btn btn-danger" style={{ marginTop: 12 }}
              disabled={saving || cancel.isPending || groups.isFetching}
              onClick={() => confirmGroup(group)}>
              {cancel.isPending && cancel.variables.id === group.id ? '취소 중…' : `묶음 #${group.id} · ${group.size}명 일괄 취소`}
            </button>}
        </article>)}
    </>}
  </section>;
}
