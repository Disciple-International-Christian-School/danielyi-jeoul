import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'wouter';
import { shiftDate } from '@/lib/history';
import { useTrainingAction, useTrainingReview } from '@/lib/training-review';

const weekLabel = (week: string) => week + ' ~ ' + shiftDate(week, 6);

export function TrainingReviewPage() {
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const query = useTrainingReview(selectedWeek);
  const action = useTrainingAction();
  const review = query.data;

  function selectWeek(week: string) {
    setSelectedWeek(week);
    setSearch('');
    setMessage('');
    action.reset();
  }

  const month = review ? review.month.slice(0, 7).replace('-', '년 ') + '월' : '';
  function closeMonth() {
    if (!review?.can_close) return;
    if (window.confirm(month + ' 결산을 마감할까요? 이 달의 미확정 ' + review.month_pending
      + '건은 집계에서 제외되며, 마감 후에는 확정하거나 취소할 수 없습니다.')) {
      setMessage('');
      action.mutate({ kind: 'close', month: review.month }, { onSuccess: () => setMessage(month + ' 결산을 마감했습니다.') });
    }
  }
  const index = review?.weeks.indexOf(review.week) ?? -1;
  const students = review?.students.filter(row => row.name.includes(search.trim())) ?? [];
  return <div className="training-review">
    <Link href="/dashboard" className="btn btn-outline"><ChevronLeft size={16} />대시보드</Link>
    <h1>체력훈련 대상자</h1>
    {query.isLoading && <p role="status">주간 기록을 불러오는 중입니다.</p>}
    {query.isError && <div className="error-box" role="alert">{query.error.message} <button className="btn btn-outline" onClick={() => query.refetch()}>다시 시도</button></div>}
    {query.isSuccess && !review && <p>결산된 주간 기록이 없습니다.</p>}
    {review && <section className="card card-pad">
      <div className="training-toolbar">
        <div className="filter-bar" aria-label="주간 기록 선택">
          <button className="btn btn-outline" disabled={action.isPending || index + 1 >= review.weeks.length}
            onClick={() => selectWeek(review.weeks[index + 1])}><ChevronLeft size={16} />이전 주</button>
          <select className="select" aria-label="결산 주" value={review.week} disabled={action.isPending}
            onChange={event => selectWeek(event.target.value)}>
            {review.weeks.map(week => <option key={week} value={week}>{weekLabel(week)}</option>)}
          </select>
          <button className="btn btn-outline" disabled={action.isPending || index <= 0}
            onClick={() => selectWeek(review.weeks[index - 1])}>다음 주<ChevronRight size={16} /></button>
        </div>
        {review.can_close && <button className="btn btn-outline" disabled={action.isPending} onClick={closeMonth}>{month} 결산 마감</button>}
      </div>
      <p className="muted">{month} 결산{review.month_closed ? ' 마감됨' : ''} · 후보 {review.students.length}명 · 확정 {review.students.filter(row => row.confirmed).length}명</p>
      <input className="input" type="search" value={search} aria-label="학생 이름 검색" placeholder="학생 이름 검색"
        onChange={event => setSearch(event.target.value)} />
      {action.error && <p role="alert" className="danger-text">{action.error.message}</p>}
      <p role="status" className="training-feedback">{message}</p>
      {students.length === 0 ? <p>{search.trim() ? '이름이 일치하는 학생이 없습니다.' : '이번 주에 기준을 충족한 학생이 없습니다.'}</p> :
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>학생</th><th>학년 / 반</th><th>주간 NET</th><th>사유</th><th>체력훈련 확정</th></tr></thead>
          <tbody>{students.map(row => <tr key={row.id}>
            <td><strong>{row.name}</strong></td><td>{row.homeroom ?? row.grade + '학년'}</td><td>{row.net}</td>
            <td>{row.reasons.join(' · ')}</td>
            <td><div className="filter-bar">
              {(row.confirmed || !review.editable) && <span className={'pill ' + (row.confirmed ? 'pill-training' : 'pill-neutral')}>{row.confirmed ? '확정' : '미확정'}</span>}
              {review.editable && <button type="button" className={'btn ' + (row.confirmed ? 'btn-outline' : 'btn-primary')}
                aria-label={row.name + (row.confirmed ? ' 확정 취소' : ' 체력훈련 확정')} disabled={action.isPending}
                onClick={() => {
                  setMessage('');
                  action.mutate({ kind: 'review', week: review.week, student: row }, {
                    onSuccess: () => setMessage(row.name + (row.confirmed ? ' 학생의 확정을 취소했습니다.' : ' 학생의 체력훈련을 확정했습니다.')),
                  });
                }}>{row.confirmed ? '확정 취소' : '체력훈련 확정'}</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
    </section>}
  </div>;
}
