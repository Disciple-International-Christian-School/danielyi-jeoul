import { useRef, useState } from 'react';
import { useCancelPenaltyGroup, usePenaltyGroups, type PenaltyGroup } from '../lib/api';

const kst = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function summary(group: PenaltyGroup) {
  const room = group.homeroom || (group.grade == null ? '학급 미확인' : `G${group.grade}${group.historical ? '' : ' 전체'}`);
  return `${group.historical && group.grade != null ? '복원 당시 명부 ' : ''}${room} · 최초 ${group.size}명 · 각 ${group.points}점`;
}

function receipt(group: PenaltyGroup) {
  return `입력 ${kst.format(new Date(group.created_at))} · 묶음 #${group.id}`;
}

export function PenaltyGroups({ initialDay, saving }: { initialDay: string; saving: boolean }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(initialDay);
  const [recent, setRecent] = useState(false);
  const groups = usePenaltyGroups(recent ? null : day, open);
  const cancel = useCancelPenaltyGroup();
  const busy = useRef(false);

  function confirmGroup(group: PenaltyGroup) {
    if (busy.current || group.historical || group.blocked || saving || groups.isFetching) return;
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
        if (!open) { setDay(initialDay); setRecent(false); cancel.reset(); }
        setOpen(!open);
      }}>
      {open ? '단체 벌점 이력 닫기' : '단체 벌점 이력 · 일괄 취소'}
    </button>
    {open && <>
      <p className="record-meta">내가 입력한 단체 벌점 이력입니다. 소급 복원 이력은 조회만 가능합니다. 입력 시각과 발생일을 확인하세요.</p>
      <div className="field" style={{ marginTop: 16 }}>
        <label className="check-row">
          <input type="checkbox" checked={recent} disabled={cancel.isPending}
            onChange={event => { setRecent(event.target.checked); cancel.reset(); }} />
          최근 전체 이력 (최대 100개)
        </label>
        <label htmlFor="penalty-group-day">벌점 발생일</label>
        <input className="input" type="date" id="penalty-group-day" value={day} disabled={recent || cancel.isPending}
          onChange={event => { setDay(event.target.value); cancel.reset(); }} />
        <button className="btn" type="button" disabled={(!recent && !day) || groups.isFetching || cancel.isPending}
          onClick={() => void groups.refetch()}>이력 새로고침</button>
      </div>
      {cancel.isError && <p role="alert">{cancel.error.message}</p>}
      {cancel.isSuccess && <p role="status">묶음 #{cancel.variables.id} · {cancel.data === 0
        ? '이미 취소됐습니다.' : `${cancel.data}명 일괄 취소 완료`}</p>}
      {groups.isFetching && <p role="status">이력 확인 중…</p>}
      {groups.isError ? <p role="alert">{groups.error.message}</p> :
        (recent || day) && groups.data?.length === 0 ? <p>표시할 묶음이 없습니다.</p> :
        groups.data?.map(group => <article key={group.id} className="activity-row" style={{ display: 'block', overflowWrap: 'anywhere' }}>
          <strong>{summary(group)}</strong>
          <div>{group.item}</div>
          <div className="record-meta">발생일 {group.occurred_on}</div>
          <div className="record-meta">{receipt(group)}</div>
          {group.active_count != null && <div className="record-meta">
            유효 {group.active_count}명 · 취소 {group.cancelled_count ?? 0}명
            {!!group.other_count && ` · 기타 ${group.other_count}명`}
          </div>}
          {group.historical || group.blocked ? <p className="side-note">{group.historical ? '소급 복원 이력 · 조회 전용' : group.blocked}</p> :
            <button type="button" className="btn btn-danger" style={{ marginTop: 12 }}
              disabled={saving || cancel.isPending || groups.isFetching}
              onClick={() => confirmGroup(group)}>
              {cancel.isPending && cancel.variables.id === group.id ? '취소 중…' : `묶음 #${group.id} · ${group.size}명 일괄 취소`}
            </button>}
        </article>)}
    </>}
  </section>;
}
