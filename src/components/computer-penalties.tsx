import { computerLoginId } from '../../supabase/functions/_shared/computer-account';
import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Rule = { number: number; title: string; points: number };
type Student = { id: string; name: string; grade: number; homeroom: string };
type Entry = {
  id: string; student_name: string; homeroom: string; rule_numbers: number[]; descriptions: string[];
  total: number; entered_at: string; scheduled_on: string; posted_at: string | null; cancelled_at: string | null; failed: boolean;
};

const day = (date: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(date);
const time = (value: string) => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const message = (error: unknown) => (error as { message?: string })?.message ?? '다시 시도해주세요.';

export function useComputerAccount() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['computer-account', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase.from('computer_supervisors').select('id,is_active').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function ComputerAccount({ account, onCreate }: { account: ReturnType<typeof useComputerAccount>; onCreate: () => void }) {
  const toggle = useMutation({
    mutationFn: async (active: boolean) => {
      const { error } = await supabase.from('computer_supervisors').update({ is_active: active }).eq('id', 1).select('id').single();
      if (error) throw error;
    },
    onSuccess: () => account.refetch(),
  });
  const profile = account.data;
  return <section className="card card-pad computer-account">
    <h2 className="section-title">컴감 공용 계정</h2>
    <p className="section-copy">로그인 ID는 {computerLoginId}입니다. 중·고등학생의 컴퓨터 규정 벌점만 입력하며, 입력자는 ‘컴감’으로 기록됩니다.</p>
    {account.isPending ? <p role="status">계정 확인 중…</p> : account.isError
      ? <p role="alert">{message(account.error)} <button type="button" onClick={() => account.refetch()}>다시 확인</button></p>
      : profile ? <p>{computerLoginId} · {profile.is_active ? '활성' : '비활성'} <button
          className="btn btn-outline" disabled={toggle.isPending}
          onClick={() => toggle.mutate(!profile.is_active)}>{profile.is_active ? '비활성화' : '활성화'}</button></p>
      : <button type="button" className="btn btn-primary" onClick={onCreate}>컴감 공용 계정 생성</button>}
    {toggle.isError && <p role="alert">{message(toggle.error)}</p>}
  </section>;
}

export function ComputerPenaltyEntry() {
  const { session } = useAuth();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [receipt, setReceipt] = useState('');
  const request = useRef({ key: '', id: '' });
  const lock = useRef(false);
  const students = useQuery({
    queryKey: ['computer-penalty-students', session?.user.id], enabled: Boolean(session), staleTime: 60_000, queryFn: async ({ signal }) => {
      const rows: Student[] = [];
      const batch = 500;
      for (;;) {
        const { data, error } = await supabase.rpc('computer_penalty_students')
          .order('grade').order('homeroom').order('name').order('id').range(rows.length, rows.length + batch - 1).abortSignal(signal);
        if (error) throw error;
        rows.push(...data as Student[]);
        if (data.length < batch) return rows;
      }
    },
  });
  const rules = useQuery({
    queryKey: ['computer-penalty-rules', session?.user.id], enabled: Boolean(session), staleTime: 60_000, queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('computer_penalty_rules').order('number').abortSignal(signal);
      if (error) throw error;
      return data as Rule[];
    },
  });
  const needle = search.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
  const matching = (students.data ?? []).filter(s =>
    `${s.grade}학년 ${s.homeroom} ${s.name}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '').includes(needle));
  const target = (students.data ?? []).find(s => s.id === student);
  const total = (rules.data ?? []).reduce((sum, rule) => sum + (selected.includes(rule.number) ? rule.points : 0), 0);
  const save = useMutation({
    mutationFn: async () => {
      const key = JSON.stringify([student, selected]);
      if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
      const { error } = await supabase.rpc('submit_computer_penalty', { p_id: request.current.id, p_student: student, p_rules: selected });
      if (error) throw error;
    },
    onSuccess: () => {
      setReceipt(`${target?.name} · 벌점 ${total}점을 반영 대기에 등록했습니다.`);
      setSelected([]); setStudent(''); setSearch('');
      request.current = { key: '', id: '' };
      void cache.invalidateQueries({ queryKey: ['computer-penalty-history'] });
    },
    onSettled: () => { lock.current = false; },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!target || !total || lock.current) return;
    lock.current = true;
    setReceipt('');
    save.mutate();
  }
  return <form className="card card-pad computer-entry" onSubmit={submit}>
    <h1 className="section-title">컴퓨터 벌점 입력</h1>
    <p className="section-copy">선택한 규정의 벌점은 다음 등교일에 합산 반영됩니다.</p>
    <fieldset className="teacher-fields" disabled={save.isPending}>
      <div className="field"><label htmlFor="computer-student-filter">학생 검색</label>
        <input className="input" id="computer-student-filter" placeholder="이름 또는 학급" value={search}
          onChange={e => { setSearch(e.target.value); setStudent(''); }} />
        <label htmlFor="computer-student">중·고등학생 선택</label>
        <select className="select" id="computer-student" required value={student} onChange={e => setStudent(e.target.value)}>
          <option value="">{students.isPending ? '불러오는 중…' : '학생 선택'}</option>
          {matching.map(s => <option key={s.id} value={s.id}>{s.homeroom} · {s.name}</option>)}
        </select>
        {students.isError && <p role="alert">{message(students.error)} <button type="button" onClick={() => students.refetch()}>다시 확인</button></p>}
        {students.isSuccess && matching.length === 0 && <span role="status">일치하는 학생이 없습니다.</span>}
      </div>
      <fieldset className="computer-rules"><legend>위반 규정 선택 · 복수 선택 가능</legend>
        {rules.isPending && <p role="status">규정 불러오는 중…</p>}
        {rules.isError && <p role="alert">{message(rules.error)} <button type="button" onClick={() => rules.refetch()}>다시 확인</button></p>}
        {rules.data?.map(rule => <label key={rule.number} className="computer-rule">
          <input type="checkbox" checked={selected.includes(rule.number)} onChange={e => {
            setSelected(e.target.checked ? [...selected, rule.number].sort((a,b) => a-b) : selected.filter(n => n !== rule.number));
          }} /><span>{rule.number}. {rule.title}</span><strong>{rule.points}점</strong>
        </label>)}
      </fieldset>
      <div className="teacher-entry-actions"><strong aria-live="polite">{selected.length}개 선택 · 합계 {total}점</strong>
        <button className="btn btn-primary" disabled={!target || !total}>{save.isPending ? '저장 중…' : '벌점 등록'}</button></div>
    </fieldset>
    {save.isError && <p role="alert">{message(save.error)}</p>}
    {receipt && <p role="status">{receipt} <Link href="/computer/pending">대기 내역 보기</Link></p>}
  </form>;
}

export function ComputerPenaltyHistory() {
  const { session, admin } = useAuth();
  const cache = useQueryClient();
  const [pendingOnly, setPendingOnly] = useState(true);
  const [page, setPage] = useState(0);
  const size = 25;
  const history = useQuery({
    queryKey: ['computer-penalty-history', session?.user.id, pendingOnly, page], enabled: Boolean(session), refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('computer_penalty_history', { p_pending: pendingOnly })
        .order('entered_at', { ascending: false }).order('id').range(page * size, (page + 1) * size).abortSignal(signal);
      if (error) throw error;
      return data as Entry[];
    },
  });
  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('cancel_computer_penalty', { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['computer-penalty-history'] }),
  });
  return <section className="card card-pad">
    <h1 className="section-title">컴퓨터 벌점 대기</h1>
    <label className="field computer-filter">표시할 기록
      <select className="select" value={pendingOnly ? 'pending' : 'all'} onChange={e => { setPendingOnly(e.target.value === 'pending'); setPage(0); }}>
        <option value="pending">반영 대기</option><option value="all">전체 기록</option>
      </select></label>
    {history.isPending ? <p role="status">불러오는 중…</p> : history.isError ? <p role="alert">{message(history.error)} <button onClick={() => history.refetch()}>다시 확인</button></p>
      : history.data.length === 0 ? <p>표시할 기록이 없습니다.</p> : <div className="table-wrap"><table className="data-table">
        <thead><tr>{['학생', '규정', '벌점', '입력자', '입력 시각', '반영 예정일', '상태'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{history.data.slice(0, size).map(r => <tr key={r.id}><td>{r.homeroom} · {r.student_name}</td>
          <td className="computer-history-rules">{r.descriptions.map((label, i) => <div key={r.rule_numbers[i]}>{r.rule_numbers[i]}. {label}</div>)}</td>
          <td>−{r.total}</td><td>컴감</td><td>{time(r.entered_at)}</td><td>{r.scheduled_on}</td>
          <td>{r.cancelled_at ? '취소 · ' + time(r.cancelled_at) : r.posted_at ? '반영 완료 · ' + time(r.posted_at) : r.failed ? '반영 실패 · 재시도 대기' : '반영 대기'}
            {admin?.role === 'COMPUTER' && !r.posted_at && !r.cancelled_at && day(new Date(r.entered_at)) === day(new Date()) &&
              <button className="btn btn-outline" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id)}>취소</button>}</td>
        </tr>)}</tbody></table></div>}
    {cancel.isError && <p role="alert">{message(cancel.error)}</p>}
    {(page > 0 || (history.data?.length ?? 0) > size) && <div className="toolbar-right">
      <button className="btn btn-outline" disabled={!page} onClick={() => setPage(page - 1)}>이전</button>
      <button className="btn btn-outline" disabled={(history.data?.length ?? 0) <= size} onClick={() => setPage(page + 1)}>다음</button>
    </div>}
  </section>;
}
