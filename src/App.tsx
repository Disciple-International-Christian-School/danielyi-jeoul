import { PenaltyGroups } from '@/components/penalty-groups';
import { schoolLevelForGrade } from '@/lib/school-level';
import { TestProfilePage, TestProfileResults, findTestProfiles } from '@/components/test-profiles';
import { computerLoginId, usesComputerIdentity } from '../supabase/functions/_shared/computer-account';
import { ComputerAccount, ComputerPenaltyEntry, ComputerPenaltyHistory, useComputerAccount } from '@/components/computer-penalties';
import { TeacherHistory } from '@/components/teacher-points';
import { TeacherPortal } from '@/components/teacher-portal';
import { SeondoSettlementRows } from '@/components/seondo-settlement';
import { StudentHistory } from '@/components/point-history';
import { WeeklyImportPage } from '@/components/weekly-import';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BedDouble,
  BookOpenCheck,
  Check,
  ChevronLeft,
  CircleHelp,
  Database,
  FileSpreadsheet,
  Gauge,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Moon,
  Sun,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Link, Redirect, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';

import {
  PUNISHMENT_TYPES,
  reflectionIsOnNotice,
  getAdminAccountsQueryKey,
  getGetDashboardQueryKey,
  getGetStudentQueryKey,
  getListPointItemsQueryKey,
  getListPunishmentsQueryKey,
  getListReflectionsQueryKey,
  getDisciplineRosterQueryKey,
  getWeeklyDisciplineReportQueryKey,
  getListStudentsQueryKey,
  getCoreMigrationReadinessQueryKey,
  getDisciplineCoreFkReadinessQueryKey,
  getDisciplineCoreCalcParityQueryKey,
  getDisciplineCoreCutoverStatusQueryKey,
  getStudentSummaryCoreParityQueryKey,
  getCoreStudentReadinessQueryKey,
  getCoreSetupStatusQueryKey,
  getDepartmentMeritStatusQueryKey,
  getDepartmentMeritAdminQueryKey,
  getDepartmentMembersQueryKey,
  getGrade9AssignmentsQueryKey,
  useWeeklyDisciplineReport,
  useSeondoNotice,
  useSeondoNoticeAction,
  useSeondoSettlement,
  useAdminAccounts,
  useAssignCurrentGrade9Section,
  useCoreMigrationReadiness,
  useDisciplineCoreFkReadiness,
  useDisciplineCoreCalcParity,
  useDisciplineCoreCutoverStatus,
  useStudentSummaryCoreParity,
  useCoreStudentReadiness,
  useCoreSetupStatus,
  useCreateDepartmentWithMeritRule,
  useCreatePointItem,
  useCreatePointRecord,
  countMatchingPoints,
  useCreateGroupPoint,
  useCreatePunishment,
  useDeletePointItem,
  useDeletePointRecord,
  useDisciplineAuditLogs,
  useDepartmentCurrentMembers,
  useDepartmentMeritAdmin,
  useDepartmentMeritStatus,
  useEnsureWeeklyDepartmentMerits,
  useGetStudent,
  useImportPointItems,
  useInitializeCurrentAcademicTerm,
  useGrade9Assignments,
  useListPointItems,
  useListPointRecords,
  useListPunishments,
  useListReflections,
  useListDashboardStudents,
  useDisciplineRoster,
  useChangeAdminPassword,
  useProvisionAdminAccount,
  useSetDepartmentActive,
  useSetDepartmentStudentMembership,
  useSetPunishmentViolation,
  useUpdateAdminProfile,
  useUpdatePointItem,
  useUpdatePointRecord,
  useUpdateReflection,
  type AdminAccount,
  type DisciplineScope,
  type PointItem,
  type PointRecord,
  type Reflection,
  type Punishment,
  type Role,
  type WeeklyDisciplineReport,
} from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabase, supabaseConfigured } from '@/lib/supabase';
import './index.css';
import { ReflectionGroupSettingsForm } from '@/components/reflection-group-settings';
import { defaultReflectionGroups, useReflectionGroups, type ReflectionGroupSettings } from '@/lib/reflection-groups';
import { DashboardView } from '@/components/dashboard';
import { selectNoticeForDay, canFinalizeDailyNotice } from '@/lib/seondo-notice-day';
import { isDoubleReflection, normalizeReflectionName, reflectionMatchesFilter, type ReflectionListFilter } from '@/lib/reflection-queue';
import { shiftDate } from '@/lib/history';

const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const buildCommit = /^[0-9a-f]{40}$/i.test(__BUILD_COMMIT__) ? __BUILD_COMMIT__ : null;

type NoticeTone = 'success' | 'error';
const NoticeContext = createContext<(message: string, tone?: NoticeTone) => void>(() => undefined);

function dateLabel(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' }).format(new Date(value));
}
function dateTimeLabel(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' }).format(new Date(value));
}
function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
function currentWeekMonday() {
  const value = new Date(today() + 'T12:00:00+09:00');
  const offset = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - offset);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}
function dashboardCalendar() {
  const date = today();
  const [year, month, day] = date.split('-').map(Number);
  const firstDayOffset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const week = Math.ceil((day + firstDayOffset) / 7);
  const label = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  }).format(new Date(date + 'T12:00:00+09:00'));
  return { date, label, weekLabel: `${year}년 ${month}월 ${week}주차 · 월요일 시작` };
}
function matchesDisciplineScope(grade: number, scope: DisciplineScope | null | undefined) {
  return !scope || scope === 'ALL'
    || (scope === 'ELEMENTARY' && grade <= 6)
    || (scope === 'MIDDLE' && grade >= 7 && grade <= 8)
    || (scope === 'HIGH' && grade >= 9);
}
function errText(error: unknown) { return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.'; }

function Brand() {
  return <Link href="/" className="brand" data-testid="link-brand">
    <span className="brand-mark" aria-hidden="true">저울</span>
    <span className="brand-name">다니엘의 저울</span>
  </Link>;
}

function BuildVersion({ mobile = false }: { mobile?: boolean }) {
  return <div
    className={`build-version${mobile ? ' build-version-mobile' : ''}`}
    title={buildCommit ? `배포 커밋: ${buildCommit}` : '이 빌드에는 Git 커밋 정보가 없습니다.'}
    data-testid="text-build-version"
  >배포 · {buildCommit?.slice(0, 7) ?? '커밋 미확인'}</div>;
}

function Toast({ message, tone, onClose }: { message: string; tone: NoticeTone; onClose: () => void }) {
  return <div className="toast-note" data-tone={tone} role="status" data-testid="status-toast">
    <span>{message}</span><button className="btn btn-icon" onClick={onClose} aria-label="알림 닫기" data-testid="button-close-toast"><X size={15} /></button>
  </div>;
}

const ThemeContext = createContext({ dark: false, toggle: () => {} });
function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(() => {
    try {
      const saved = window.localStorage.getItem('dics-theme');
      return saved === 'dark' || (saved == null && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    try { window.localStorage.setItem('dics-theme', dark ? 'dark' : 'light'); } catch { /* Storage may be unavailable. */ }
  }, [dark]);
  return <ThemeContext.Provider value={{ dark, toggle: () => setDark((value) => !value) }}>{children}</ThemeContext.Provider>;
}
function useTheme() { return useContext(ThemeContext); }
function ThemeToggle({ dark, toggle, iconOnly = false }: { dark: boolean; toggle: () => void; iconOnly?: boolean }) {
  return <button type="button" className={`theme-toggle${iconOnly ? ' theme-toggle-icon' : ''}`} onClick={toggle} aria-label={dark ? '라이트 모드로 전환' : '다크 모드로 전환'} aria-pressed={dark} title={dark ? '라이트 모드' : '다크 모드'} data-testid="button-toggle-theme">
    {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    {!iconOnly && <span>{dark ? '라이트' : '다크'}</span>}
  </button>;
}
function WeeklyMeritBootstrap() {
  const ensure = useEnsureWeeklyDepartmentMerits();
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  useEffect(() => {
    ensure.mutate(undefined, {
      onSuccess: (inserted) => {
        queryClient.invalidateQueries({ queryKey: getDepartmentMeritStatusQueryKey() });
        if (inserted > 0) {
          queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListReflectionsQueryKey() });
        queryClient.invalidateQueries({ queryKey: ['seondo-notice'] });
          queryClient.invalidateQueries({ queryKey: getWeeklyDisciplineReportQueryKey() });
          notify(`이번 주 부서활동 상점 ${inserted}건을 자동 반영했습니다.`);
        }
      },
    });
    // The RPC is idempotent; run on entry to the operations console.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
function AppShell({ children, role }: { children: ReactNode; role: Role }) {
  const [location] = useLocation();
  const { admin, signOut } = useAuth();
  const { dark, toggle } = useTheme();
  const [, setLocation] = useLocation();
  const [notice, setNotice] = useState<{ message: string; tone: NoticeTone } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const compact = window.matchMedia('(max-width: 820px)').matches;
    try {
      const preference = window.localStorage.getItem('daniels-sidebar-collapsed');
      return preference === null ? compact : preference === 'true';
    } catch {
      return compact;
    }
  });
  useEffect(() => {
    try { window.localStorage.setItem('daniels-sidebar-collapsed', String(sidebarCollapsed)); } catch { /* Storage unavailable. */ }
  }, [sidebarCollapsed]);
  const nav = [
    { href: '/dashboard', label: '대시보드', icon: LayoutDashboard, roles: ['SEONDO', 'SASAENG'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/points/positive', label: '상점 입력', icon: ArrowUpRight, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/points/positive/departments', label: '부서상점 자동반영', icon: RefreshCw, roles: ['SEONDO'] as Role[], leadOnly: true, group: 'work', child: true },
    { href: '/points/positive/items', label: '상점항목관리', icon: SlidersHorizontal, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: true },
    { href: '/points/negative', label: '벌점 입력', icon: ArrowDownRight, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/points/negative/items', label: '벌점항목관리', icon: SlidersHorizontal, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: true },
    { href: '/reflections', label: '반성문 대상자', icon: BookOpenCheck, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/reports', label: '공지·출력', icon: Printer, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/students', label: '학생 명부', icon: Users, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/computer/entry', label: '컴퓨터 벌점 입력', icon: ArrowDownRight, roles: ['COMPUTER'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/computer/pending', label: '컴퓨터 벌점 대기', icon: BookOpenCheck, roles: ['COMPUTER', 'SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/teacher-records', label: '교사 상벌점 종합 기록', icon: BookOpenCheck, roles: ['SEONDO'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/punishments', label: '기숙사 처분', icon: BedDouble, roles: ['SASAENG'] as Role[], leadOnly: false, group: 'work', child: false },
    { href: '/admins', label: '관리자 계정', icon: ShieldAlert, roles: ['SEONDO'] as Role[], leadOnly: true, group: 'manage', child: false },
    { href: '/core-setup', label: 'Core 설정', icon: Users, roles: ['SEONDO'] as Role[], leadOnly: true, group: 'manage', child: false },
    { href: '/audit', label: '감사 로그', icon: Database, roles: ['SEONDO'] as Role[], leadOnly: true, group: 'manage', child: false },
  ];
  const visibleNav = nav.filter((item) => item.roles.includes(role) && (!item.leadOnly || admin?.isLead));
  const title = [...nav].reverse().find((item) => location === item.href || location.startsWith(item.href + '/'))?.label ?? '대시보드';
  const displayName = admin?.displayName ?? '관리자';
  const roleLabel = admin?.roleLabel ?? (role === 'SASAENG' ? '사생회' : '선도부');
  const handleSignOut = async () => { await signOut(); setLocation('/'); };
  return <NoticeContext.Provider value={(message, tone = 'success') => setNotice({ message, tone })}><div className="app-shell">
    {role === 'SEONDO' && <WeeklyMeritBootstrap />}
    <aside id="app-sidebar" className={`sidebar${sidebarCollapsed ? ' is-collapsed' : ''}${mobileMenuOpen ? ' is-open' : ''}`}
      onKeyDown={(event) => { if (event.key === 'Escape' && mobileMenuOpen) setMobileMenuOpen(false); }}>
      <div className="sidebar-header">
        <Brand />
        <button type="button" className="sidebar-toggle sidebar-desktop-toggle"
          aria-label={sidebarCollapsed ? '왼쪽 메뉴 펼치기' : '왼쪽 메뉴 접기'} aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? '왼쪽 메뉴 펼치기' : '왼쪽 메뉴 접기'} onClick={() => setSidebarCollapsed((value) => !value)}>
          {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <button type="button" className="sidebar-toggle sidebar-mobile-close" aria-label="메뉴 닫기" onClick={() => setMobileMenuOpen(false)}>
          <X size={18} />
        </button>
      </div>
      <div className="nav-label">운영 메뉴</div>
      <nav className="nav-list" aria-label="주요 메뉴">
        {visibleNav.map((item, index) => {
          const Icon = item.icon;
          const active = location === item.href || (location.startsWith(item.href + '/') && !visibleNav.some((other) => other.href !== item.href && other.href.startsWith(item.href + '/') && (location === other.href || location.startsWith(other.href + '/'))));
          return <div key={item.href}>
            {item.group === 'manage' && visibleNav[index - 1]?.group !== 'manage' && <div className="nav-label nav-section-label">관리·기준</div>}
            <Link href={item.href} className={`nav-link ${item.child ? 'nav-child ' : ''}${active ? 'active' : ''}`} title={item.label} aria-label={item.label} onClick={() => setMobileMenuOpen(false)} aria-current={active ? 'page' : undefined} data-testid={`link-nav-${item.href.slice(1).replaceAll('/', '-')}`}>
              <Icon size={16} strokeWidth={1.8} /><span>{item.label}</span>
            </Link>
          </div>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <BuildVersion />
        <div className="user-mini">
          <div className="avatar" data-testid="avatar-admin">{displayName.slice(0, 1)}</div>
          <div className="user-mini-copy"><div className="user-mini-name" data-testid="text-admin-name">{displayName}</div><div className="user-mini-meta">{roleLabel}</div></div>
        </div>
        <button className="nav-link" aria-label="로그아웃" title="로그아웃" onClick={handleSignOut} data-testid="button-sign-out"><LogOut size={16} /><span>로그아웃</span></button>
      </div>
    </aside>
    {mobileMenuOpen && <button type="button" className="sidebar-backdrop" aria-label="메뉴 닫기" onClick={() => setMobileMenuOpen(false)} />}
    <main className="main-area">
      <header className="topbar">
        <button type="button" className="mobile-menu-toggle" onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? '메뉴 닫기' : '메뉴 열기'} aria-expanded={mobileMenuOpen} aria-controls="app-sidebar">{mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        <div className="mobile-brand"><span className="brand-mark">저울</span><span>다니엘의 저울</span></div>
        <div className="topbar-title">{title}</div>
        <div className="topbar-actions"><span className="topbar-date">{new Intl.DateTimeFormat('ko-KR', { dateStyle: 'full', timeZone: 'Asia/Seoul' }).format(new Date())}</span><ThemeToggle dark={dark} toggle={toggle} iconOnly /><span className="pill pill-positive" data-testid="status-health"><Gauge size={12} /> 운영 중</span></div>
      </header>
      <div className="content page-enter">{children}<BuildVersion mobile /></div>
    </main>
    {notice && <Toast message={notice.message} tone={notice.tone} onClose={() => setNotice(null)} />}
  </div></NoticeContext.Provider>;
}

function LoadingState() {
  return <div className="app-loading"><div className="loading-stack"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div></div>;
}
function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  const message = errText(error);
  return <div className="error-box"><AlertTriangle size={24} /><p>{/statement timeout/i.test(message) ? '조회 시간이 초과됐습니다. 다시 시도해 주세요.' : message}</p><button className="btn btn-outline" onClick={retry} data-testid="button-retry"><RefreshCw size={14} /> 다시 시도</button></div>;
}
function EmptyState({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-state"><Database size={28} /><strong>{title}</strong><p>{copy}</p></div>;
}
function PageHeader({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return <div className="page-toolbar"><div><div className="eyebrow">{eyebrow}</div><h1 className="heading">{title}</h1><p className="subheading">{copy}</p></div>{action && <div className="toolbar-right">{action}</div>}</div>;
}
function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { admin, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (admin?.role !== role) return <Redirect to="/dashboard" />;
  return <>{children}</>;
}

function LeadGate({ children }: { children: ReactNode }) {
  const { admin, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (admin?.role !== 'SEONDO' || !admin.isLead) return <Redirect to="/dashboard" />;
  return <>{children}</>;
}

function DashboardPage() {
  const notice = useSeondoNotice(today());
  // The dashboard computes its cards from student/reflection rows. Do not run
  // v_dashboard_counts (which recomputes the costly student summary 3 times).
  const students = useListDashboardStudents();
  const reflections = useListReflections(notice.data);
  const departmentStatus = useDepartmentMeritStatus();
  const { admin } = useAuth();
  if (students.isLoading) return <LoadingState />;
  const refresh = () => { students.refetch(); reflections.refetch(); notice.refetch(); };
  const error = students.error ?? reflections.error ?? notice.error;
  if (!students.data) return <ErrorState error={students.error} retry={() => students.refetch()} />;
  const reflectionsReady = Boolean(reflections.data && notice.data && !reflections.error && !notice.error);
  return <>{error && <p role="status" className="muted">일부 정보를 갱신하지 못했습니다. 확인된 항목을 표시합니다. <button type="button" className="btn btn-outline" onClick={refresh}>다시 불러오기</button></p>}
  <DashboardView
    students={students.data.filter(student => matchesDisciplineScope(student.grade, admin?.disciplineScope))}
    reflections={(reflections.data ?? []).filter(reflection => matchesDisciplineScope(reflection.grade, admin?.disciplineScope))}
    reflectionsReady={reflectionsReady}
    calendar={dashboardCalendar()}
    seondoActive={Boolean(notice.data?.active)}
    scope={admin?.disciplineScope}
    isLead={Boolean(admin?.isLead)}
    departments={{ data: departmentStatus.data, loading: departmentStatus.isLoading, error: departmentStatus.isError }}
  /></>;
}

function SasaengDashboardPage() {
  const punishments = useListPunishments();
  const calendar = dashboardCalendar();
  if (punishments.isLoading) return <LoadingState />;
  if (punishments.isError) return <ErrorState error={punishments.error} retry={() => punishments.refetch()} />;
  const active = (punishments.data ?? []).filter((row) => row.startDate <= calendar.date && row.endDate >= calendar.date);
  const students = new Set(active.map((row) => row.coreStudentId)).size;
  const violated = new Set(active.filter((row) => row.violated).map((row) => row.coreStudentId)).size;
  return <div>
    <PageHeader eyebrow="오늘의 사생회 현황" title={calendar.label} copy={calendar.weekLabel + ' · 기숙사 처분 진행 현황'} action={<Link href="/punishments" className="btn btn-primary"><Plus size={15} /> 기숙사 처분</Link>} />
    <div className="metric-grid sasaeng-metrics" style={{ marginTop: 30 }}>
      <div className="card metric-card"><BedDouble size={18} /><div className="metric-value">{students}</div><div className="metric-label">오늘 처분 중인 학생</div><div className="metric-note">기간에 오늘이 포함된 학생 수</div></div>
      <div className="card metric-card"><ShieldAlert size={18} /><div className="metric-value">{violated}</div><div className="metric-label">위반 표시 학생</div><div className="metric-note">진행 중 처분의 위반 기록</div></div>
    </div>
    <div className="section-row"><div><h2 className="section-title">오늘 확인할 처분</h2><p className="section-copy">현재 처분 기간인 학생을 표시합니다.</p></div></div>
    <div className="card card-pad">
      {active.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>학생</th><th>처분</th><th>시작일</th><th>종료일</th><th>위반</th></tr></thead><tbody>{active.map((row) => <tr key={row.id}><td>{row.studentName}</td><td>{row.types.join(' · ')}</td><td>{row.startDate}</td><td>{row.endDate}</td><td>{row.violated ? '표시됨' : '없음'}</td></tr>)}</tbody></table></div> : <EmptyState title="진행 중인 기숙사 처분이 없습니다" copy="새 처분은 기숙사 처분 메뉴에서 등록합니다." />}
    </div>
  </div>;
}

function StudentsPage() {
  const students = useDisciplineRoster();
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const rows = (students.data ?? []).filter((student) =>
    !needle
    || student.name.toLowerCase().includes(needle)
    || (student.studentNo ?? '').toLowerCase().includes(needle)
    || (student.homeroom ?? '').toLowerCase().includes(needle)
  );

  if (students.isLoading) return <LoadingState />;
  if (students.isError) return <ErrorState error={students.error} retry={() => students.refetch()} />;

  return <div>
    <PageHeader
      eyebrow="DICS Core"
      title="학생 명부"
      copy="학생 원본은 DICS Core에서 관리합니다. 다니엘의 저울에서는 명부를 별도로 추가·삭제하지 않습니다."
    />

    <div className="section-row">
      <div><h2 className="section-title">현재 학적 <span className="muted">{students.data?.length ?? 0}</span></h2></div>
      <div className="search-box"><Search size={15} /><input
        className="input"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="이름 · 학번 · 반 검색"
        aria-label="학생 검색"
        data-testid="input-students-search"
      /></div>
    </div>

    <div className="roster-grid">
      {[...new Set(rows.map(student => student.grade))].sort((a, b) => a - b).map(grade => {
        const gradeStudents = rows.filter(student => student.grade === grade).sort((a, b) =>
          (a.homeroom ?? '').localeCompare(b.homeroom ?? '', 'ko') || a.name.localeCompare(b.name, 'ko'));
        return <section key={grade} className="card roster-grade" aria-label={grade + '학년'}>
          <h3>{schoolLevelForGrade(grade)?.label} {grade}학년 <span className="muted">{gradeStudents.length}명</span></h3>
          <ul>{gradeStudents.map(student => <li key={student.id}>
            <Link href={'/students/' + (student.coreStudentId ?? student.id)} data-testid={'link-student-' + student.id}>
              <span>{student.name}</span><span className="muted">{student.homeroom}</span>
            </Link>
          </li>)}</ul>
        </section>;
      })}
    </div>
    <TestProfileResults search={search} />
    {rows.length === 0 && findTestProfiles(search).length === 0 && <EmptyState title="학생이 없습니다" copy="검색어 또는 DICS Core 명부를 확인하세요." />}

    <div className="side-note" style={{ marginTop: 18 }}>
      <strong>명부 관리 원칙</strong><br />
      학생 추가·학번·생년월일·성별·학년/반 변경은 DICS Core roster에서 처리하고, 이 앱은 생활지도 데이터만 관리합니다.
    </div>
  </div>;
}

function StudentDetailPage() {
  const params = useParams<{ id: string }>();
  const studentRef = params.id;
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [studentRef]);
  const queryClient = useQueryClient();
  const detail = useGetStudent(studentRef);
  const [recordType, setRecordType] = useState<'ALL' | 'POSITIVE' | 'NEGATIVE'>('ALL');
  const [recordPeriod, setRecordPeriod] = useState<'ALL' | '7D' | '30D' | '90D'>('30D');
  const [recordOrder, setRecordOrder] = useState<'DESC' | 'ASC'>('DESC');
  const recordStartsOn = recordPeriod === 'ALL' ? undefined : shiftDate(today(), -({ '7D': 6, '30D': 29, '90D': 89 }[recordPeriod]));
  const recordParams = {
    studentRef,
    limit: 500,
    type: recordType === 'ALL' ? undefined : recordType,
    startsOn: recordStartsOn,
    endsOn: recordPeriod === 'ALL' ? undefined : today(),
    order: recordOrder,
  } as const;
  const records = useListPointRecords(recordParams);
  const deleteRecord = useDeletePointRecord();
  const updateRecord = useUpdatePointRecord();
  const setViolation = useSetPunishmentViolation();
  const notify = useContext(NoticeContext);
  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !detail.data) return <ErrorState error={detail.error} retry={() => detail.refetch()} />;
  const student = detail.data;
  const pointBusy = deleteRecord.isPending || updateRecord.isPending;
  const removeRecord = (record: PointRecord) => {
    const kind = record.type === 'NEGATIVE' ? '벌점' : '상점';
    const warning = record.reflection?.submitted
      ? '제출 처리된 기록입니다. 제출 이력과 상점 배정을 먼저 확인하세요.'
      : record.type === 'NEGATIVE'
        ? '오늘 출력 마감 때 상점이 쓰인 벌점은 취소 시 다시 상쇄합니다. 제출 완료나 기한 변경 등으로 자동 정정이 어려우면 취소가 중단됩니다.'
        : '이미 사용한 상점인지 확인하세요. 상점 취소는 반성문 분량을 자동으로 다시 계산하지 않습니다.';
    const prompt = [
      `${student.name} · ${kind} ${record.points}점 · ${record.item}`,
      `발생일 ${record.recordedAt} · 입력 ${dateTimeLabel(record.createdAt)} · #${record.id}`,
      warning,
      '선택한 한 건만 취소할까요?',
    ].join('\n');
    if (pointBusy || !window.confirm(prompt)) return;
    deleteRecord.mutate({ id: record.id }, {
      onSuccess: () => notify('점수 기록을 취소했습니다.'),
      onError: error => notify(errText(error), 'error'),
    });
  };
  const editRecord = (record: PointRecord) => {
    const nextPoints = window.prompt('점수를 입력하세요.', String(record.points));
    if (!nextPoints || Number.isNaN(Number(nextPoints))) return;
    updateRecord.mutate({ id: record.id, data: { points: Number(nextPoints), item: record.item, recordedAt: record.recordedAt, enteredByName: record.enteredByName, reflectionSubmitted: record.reflection?.submitted ?? null } }, { onSuccess: () => { notify('점수 기록을 수정했습니다.'); }, onError: (error) => notify(errText(error), 'error') });
  };
  const toggleViolated = (punishment: Punishment) => setViolation.mutate({ id: punishment.id, violated: !punishment.violated }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetStudentQueryKey(studentRef) }), onError: (error) => notify(errText(error), 'error') });
  return <div><Link href="/students" className="btn btn-outline" data-testid="link-back-students"><ChevronLeft size={15} /> 학생 목록</Link><div style={{ marginTop: 25 }} className="detail-hero"><div><div className="eyebrow">학생 상세 기록</div><h1 className="heading">{student.name}</h1><p className="subheading">{student.homeroom ?? (student.grade + '학년')}{student.studentNo ? ' · ' + student.studentNo : ''}</p><div className="status-list">{student.statuses.length ? student.statuses.map((status) => <span className="pill pill-warning" key={status}>{status}</span>) : <span className="pill pill-positive"><Check size={11} /> 현재 양호</span>}</div></div><div className="detail-avatar">{student.name.slice(0, 1)}</div></div>{student.isActive !== false && <div className="metric-grid student-detail-metrics"><div className="card metric-card"><div className="metric-label">주간 상점</div><div className="metric-value success-text">+{student.weeklyPositivePoints}</div></div><div className="card metric-card"><div className="metric-label">주간 벌점</div><div className="metric-value danger-text">−{student.weeklyPenaltyPoints}</div></div><div className="card metric-card"><div className="metric-label">주간 상벌NET</div><div className="metric-value">{student.weeklyPositivePoints - student.weeklyPenaltyPoints}</div></div><div className="card metric-card"><div className="metric-label">이번 달 체력훈련 확정 횟수</div><div className="metric-value">{student.physicalTrainingWeeks}</div></div><div className="card metric-card"><div className="metric-label">기숙사 처분</div><div className="metric-value" style={{ fontSize: 14 }}>{student.punishment ?? '없음'}</div></div></div>}<div style={{ marginTop: 18 }}>{student.coreStudentId && <StudentHistory studentId={student.coreStudentId} />}</div><div className="detail-grid" style={{ marginTop: 18 }}><section className="card card-pad"><div className="section-row" style={{ margin: 0 }}><div><h2 className="section-title">일별 점수 이력</h2><p className="section-copy">구분과 기간을 선택하고 발생일 순서를 바꿀 수 있습니다.</p></div></div><div className="record-history-controls"><select className="select" aria-label="점수 구분" value={recordType} onChange={(event) => setRecordType(event.target.value as typeof recordType)} data-testid="select-record-type"><option value="ALL">상점·벌점 전체</option><option value="POSITIVE">상점만</option><option value="NEGATIVE">벌점만</option></select><select className="select" aria-label="조회 기간" value={recordPeriod} onChange={(event) => setRecordPeriod(event.target.value as typeof recordPeriod)} data-testid="select-record-period"><option value="7D">최근 7일</option><option value="30D">최근 30일</option><option value="90D">최근 90일</option><option value="ALL">전체 기간</option></select><select className="select" aria-label="발생일 정렬" value={recordOrder} onChange={(event) => setRecordOrder(event.target.value as typeof recordOrder)} data-testid="select-record-order"><option value="DESC">최신순</option><option value="ASC">오래된순</option></select></div>{records.isLoading ? <div className="skeleton" style={{ height: 90, marginTop: 18 }} /> : records.isError ? <ErrorState error={records.error} retry={() => records.refetch()} /> : <div className="record-list">{(records.data ?? []).map((record) => <div className="record-row" key={record.id} data-testid={`row-record-${record.id}`}><div className="record-date">{dateLabel(record.recordedAt)}</div><div className="record-main"><div className="record-item">{record.item}</div><div className="record-meta">{record.enteredByName} · 입력 {dateTimeLabel(record.createdAt)} · #{record.id}{record.recordedAt > today() ? ' · 예정' : ''}{record.reflection ? ` · 반성문 ${record.reflection.status === 'SUBMITTED' ? '제출' : record.reflection.status === 'DOUBLE' ? '2배 대상' : '미제출'}` : ''}</div></div><div className={`record-points ${record.type === 'NEGATIVE' ? 'negative' : 'positive'}`}>{record.type === 'NEGATIVE' ? '-' : '+'}{record.points}<button className="btn btn-icon btn-outline" style={{ marginLeft: 8 }} disabled={pointBusy} onClick={() => editRecord(record)} aria-label="점수 기록 수정" data-testid={`button-edit-record-${record.id}`}><Pencil size={13} /></button><button className="btn btn-icon btn-danger" style={{ marginLeft: 6 }} disabled={pointBusy} onClick={() => removeRecord(record)} aria-label={`점수 기록 #${record.id} 취소`} data-testid={`button-delete-record-${record.id}`}><Trash2 size={13} /></button></div></div>)}{(records.data ?? []).length === 0 && <EmptyState title="조건에 맞는 점수 이력이 없습니다" copy="구분 또는 조회 기간을 바꿔 확인하세요." />}</div>}</section><section className="card card-pad"><div className="section-row" style={{ margin: 0 }}><div><h2 className="section-title">기숙사 처분</h2><p className="section-copy">사생회가 기록한 처분입니다.</p></div></div>{student.punishments.length === 0 ? <EmptyState title="처분 이력 없음" copy="등록된 기숙사 처분이 없습니다." /> : <div className="activity-list">{student.punishments.map((punishment) => <div className="activity-row" key={punishment.id} data-testid={`row-punishment-${punishment.id}`}><div className="activity-mark"><BedDouble size={15} /></div><div><div className="activity-label">{punishment.types.join(' · ')}</div><div className="record-meta">{dateLabel(punishment.startDate)} — {dateLabel(punishment.endDate)}</div></div><button className={`pill ${punishment.violated ? 'pill-negative' : 'pill-neutral'}`} onClick={() => toggleViolated(punishment)} data-testid={`button-toggle-violation-${punishment.id}`}>{punishment.violated ? '위반 기록됨' : '위반 없음'}</button></div>)}</div>}</section></div></div>;
}

function PointEntryPage({ type }: { type: 'NEGATIVE' | 'POSITIVE' }) {
  const notify = useContext(NoticeContext);
  const { admin } = useAuth();
  const students = useDisciplineRoster();
  const items = useListPointItems({ type, includeInactive: false });
  const create = useCreatePointRecord();
  const createGroup = useCreateGroupPoint();
  const undo = useDeletePointRecord();
  const requestRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const savingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const [studentId, setStudentId] = useState('');
  const [groupMode, setGroupMode] = useState(false);
  const [groupGrade, setGroupGrade] = useState('');
  const [groupRoom, setGroupRoom] = useState('');
  const [itemId, setItemId] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [customItem, setCustomItem] = useState('');
  const [points, setPoints] = useState('');
  const [recordedAt, setRecordedAt] = useState(today());
  const [reflectionSubmitted, setReflectionSubmitted] = useState(false);
  const [search, setSearch] = useState('');
  const [continuousMode, setContinuousMode] = useState(type === 'NEGATIVE');
  const [recentEntries, setRecentEntries] = useState<Array<{ id: number; student: string; item: string; points: number; recordedAt: string }>>([]);

  const negative = type === 'NEGATIVE';
  const needle = search.trim().toLowerCase();
  const filteredStudents = (students.data ?? []).filter((student) =>
    !needle
    || student.name.toLowerCase().includes(needle)
    || (student.studentNo ?? '').toLowerCase().includes(needle)
    || (student.homeroom ?? '').toLowerCase().includes(needle)
  ).slice(0, 40);

  const selectedStudent = (students.data ?? []).find((student) => String(student.id) === studentId);
  const selectedItem = (items.data ?? []).find((item) => String(item.id) === itemId);
  const bulk = groupMode;
  const scopedStudents = (students.data ?? []).filter((student) => matchesDisciplineScope(student.grade, admin?.disciplineScope));
  const groupGrades = [...new Set(scopedStudents.map((student) => student.grade))].sort((a, b) => a - b);
  const gradeStudents = scopedStudents.filter((student) => student.grade === Number(groupGrade));
  const groupRooms = [...new Set(gradeStudents.flatMap((student) => student.homeroom ? [student.homeroom] : []))].sort();
  const groupStudents = gradeStudents.filter((student) => !groupRoom || student.homeroom === groupRoom);
  const groupIds = groupStudents.flatMap((student) => student.coreStudentId ? [student.coreStudentId] : []).sort();
  const groupReady = groupIds.length > 0 && groupIds.length === groupStudents.length;
  const elementaryPenalty = negative && (bulk ? Boolean(groupGrade) && Number(groupGrade) <= 6 : Boolean(selectedStudent && selectedStudent.grade <= 6));
  const entryPoints = elementaryPenalty ? '1' : points;
  const normalizeItem = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const itemNeedle = normalizeItem(itemSearch);
  const activeItems = (items.data ?? []).filter((item) => item.type === type);
  const matchingItems = activeItems.filter((item) => normalizeItem(item.name).includes(itemNeedle));
  const visibleItems = activeItems.filter((item) => item.id === selectedItem?.id || matchingItems.includes(item))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const itemGroups = elementaryPenalty ? [['1점', visibleItems] as const] : [
    ['고정 점수', visibleItems.filter((item) => item.fixedPoints != null)] as const,
    ['점수 직접 입력', visibleItems.filter((item) => item.fixedPoints == null)] as const,
  ];

  const [checkingGroup, setCheckingGroup] = useState(false);
  const saving = checkingGroup || create.isPending || createGroup.isPending;


  const resetForNextStudent = () => {
    setStudentId('');
    setSearch('');
    setReflectionSubmitted(false);
    window.setTimeout(() => searchRef.current?.focus(), 0);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!entryPoints || !admin || savingRef.current || (bulk && !groupReady)) return;
    if (!bulk && !selectedStudent?.coreStudentId) {
      notify('이 학생의 Core Identity 연결을 확인해주세요.', 'error');
      return;
    }

    const itemName = selectedItem?.name ?? customItem.trim();
    if (!itemName || (itemId && !selectedItem)) {
      notify('점수 항목을 선택하거나 사유를 입력해주세요.', 'error');
      return;
    }
    const pointValue = Number(entryPoints);
    if (bulk) {
      const groupLabel = groupRoom || `G${groupGrade} 전체`;
      const fingerprint = JSON.stringify([admin.userId, type, groupGrade, groupRoom, groupIds, itemName, pointValue, recordedAt]);
      if (requestRef.current?.fingerprint !== fingerprint) {
        savingRef.current = true;
        setCheckingGroup(true);
        try {
          const matches = await countMatchingPoints(groupIds, type, itemName, pointValue, recordedAt);
          if (!form.isConnected) return;
          const warning = matches == null
            ? '중복 여부를 확인하지 못했습니다. 기존 기록을 직접 확인한 경우에만 진행하세요.'
            : matches > 0
              ? `같은 발생일·사유·점수의 기존 기록이 ${matches}건 있습니다. 별도 사건일 때만 추가하세요.`
              : '';
          const summary = `${recordedAt} · ${groupLabel} ${groupIds.length}명 · ${itemName} · ${negative ? '벌점' : '상점'} ${pointValue}점`;
          if (!window.confirm([summary, warning, '단체 기록을 저장할까요?'].filter(Boolean).join('\n'))) return;
        } catch (error) {
          notify('중복 확인에 실패해 저장하지 않았습니다. ' + errText(error), 'error');
          return;
        } finally {
          setCheckingGroup(false);
          savingRef.current = false;
        }
        requestRef.current = { fingerprint, id: crypto.randomUUID() };
      }
      savingRef.current = true;
      createGroup.mutate({
        grade: Number(groupGrade), homeroom: groupRoom || null, studentIds: groupIds,
        type, item: itemName, points: pointValue, recordedAt, requestId: requestRef.current.id,
      }, {
        onSuccess: (count) => {
          requestRef.current = null;
          setGroupGrade('');
          setGroupRoom('');
          if (!continuousMode) { setItemId(''); setCustomItem(''); setPoints(''); }
          notify(`${groupLabel} · ${count}명 ${negative ? '벌점' : '상점'} 기록 완료`);
        },
        onError: (error) => notify(errText(error), 'error'),
        onSettled: () => { savingRef.current = false; },
      });
      return;
    }
    if (!selectedStudent?.coreStudentId) return;
    const studentName = selectedStudent.name;

    const fingerprint = JSON.stringify([selectedStudent.coreStudentId,type,itemName,pointValue,recordedAt,reflectionSubmitted]);
    if (requestRef.current?.fingerprint !== fingerprint) requestRef.current = { fingerprint, id: crypto.randomUUID() };
    savingRef.current = true;
    create.mutate({
      requestId: requestRef.current.id,
      data: {
        coreStudentId: selectedStudent.coreStudentId,
        type,
        item: itemName,
        points: pointValue,
        recordedAt,
        enteredByName: admin.displayName,
        reflectionSubmitted: negative && recordedAt <= today() ? reflectionSubmitted : false,
      },
    }, {
      onSuccess: (id) => {
        requestRef.current = null;
        setRecentEntries((current) => [
          { id, student: studentName, item: itemName, points: pointValue, recordedAt },
          ...current,
        ].slice(0, 6));

        resetForNextStudent();

        if (!continuousMode) {
          setItemId('');
          setCustomItem('');
          setPoints('');
        }

        notify(studentName + ' · ' + (negative ? '벌점' : '상점') + ' ' + pointValue + '점 ' + (recordedAt > today() ? '예정일로 저장했습니다.' : '기록 완료'));
      },
      onSettled: () => { savingRef.current = false; },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !studentId && filteredStudents.length === 1) {
      event.preventDefault();
      setStudentId(String(filteredStudents[0].id));
    }
  };

  if (students.isLoading || items.isLoading) return <LoadingState />;
  if (students.isError || items.isError) return <ErrorState error={students.error ?? items.error} retry={() => { students.refetch(); items.refetch(); }} />;

  return <div>
    <PageHeader
      eyebrow={negative ? '생활지도 기록' : '긍정 기록'}
      title={negative ? '벌점 입력' : '상점 입력'}
      copy={negative ? '학생과 사유를 선택해 기록합니다. 같은 사유는 연속으로 입력할 수 있습니다.' : '학생의 좋은 행동을 상점으로 남깁니다. 부서활동 상점은 자동반영 관리에서 확인합니다.'}
      action={<Link href={negative ? '/points/negative/items' : '/points/positive/departments'} className="btn btn-outline">{negative ? '벌점항목관리' : '부서상점 자동반영'}</Link>}
    />

    <div className="detail-grid" style={{ marginTop: 30 }}>
      <form className="card card-pad" onSubmit={submit}>
        <div className="section-row" style={{ margin: 0 }}>
          <div>
            <h2 className="section-title">새 기록</h2>
            <p className="section-copy">{continuousMode ? '저장 후 학생만 비우고 같은 조건으로 계속 입력합니다.' : '한 건씩 입력합니다.'}</p>
          </div>
          <span className={'pill ' + (negative ? 'pill-negative' : 'pill-positive')}>{negative ? '벌점' : '상점'}</span>
        </div>

        <fieldset className="form-grid" disabled={saving && bulk} style={{ margin: '25px 0 0', border: 0, padding: 0, minWidth: 0 }}>
          <label className="check-row field full">
            <input type="checkbox" checked={groupMode} disabled={saving} onChange={(event) => {
              setGroupMode(event.target.checked);
              setReflectionSubmitted(false);
            }} /> 단체 {negative ? '벌점' : '상점'}
          </label>
          {bulk ? <>
            <div className="field">
              <label htmlFor="entry-group-grade">학년</label>
              <select id="entry-group-grade" className="select" required value={groupGrade} onChange={(event) => {
                setGroupGrade(event.target.value);
                setGroupRoom('');
              }}>
                <option value="">학년 선택</option>
                {groupGrades.map((grade) => <option key={grade} value={grade}>G{grade}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="entry-group-room">반</label>
              <select id="entry-group-room" className="select" value={groupRoom} disabled={!groupGrade} onChange={(event) => setGroupRoom(event.target.value)}>
                <option value="">학년 전체</option>
                {groupRooms.map((room) => <option key={room} value={room}>{room}</option>)}
              </select>
            </div>
            {groupGrade && <div className="field full side-note">
              <strong>대상 {groupStudents.length}명</strong>
              <div className="record-meta">{groupStudents.map((student) => student.name).join(' · ')}</div>
              {!groupReady && <div className="record-meta">대상 학생의 Core 연결과 명부를 확인해주세요.</div>}
            </div>}
          </> : <div className="field full">
            <label htmlFor="entry-student">학생 검색</label>
            <div className="search-box">
              <Search size={15} />
              <input
                ref={searchRef}
                id="entry-student"
                className="input"
                lang="ko"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  if (studentId) setStudentId('');
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="이름 · 학번 · 반 검색"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                data-testid="input-point-student-search"
              />
            </div>
            <select
              className="select"
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              required
              data-testid="select-point-student"
            >
              <option value="">학생 선택</option>
              {filteredStudents.map((student) => <option key={student.id} value={student.id}>
                {student.name + ' · ' + (student.homeroom ?? (student.grade + '학년')) + (student.studentNo ? ' · ' + student.studentNo : '')}
              </option>)}
            </select>
            {needle && <TestProfileResults search={search} />}
            {needle && filteredStudents.length === 1 && !studentId && <div className="record-meta">Enter를 누르면 {filteredStudents[0].name} 학생을 바로 선택합니다.</div>}
          </div>}

          <div className="field full">
            <label htmlFor="entry-item">점수 항목</label>
            {activeItems.length > 8 && <div className="search-box">
              <Search size={15} aria-hidden="true" />
              <input className="input" aria-label="점수 항목 검색" placeholder="항목명으로 검색"
                lang="ko" autoComplete="off" value={itemSearch}
                onChange={(event) => setItemSearch(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault(); }} />
            </div>}
            <select
              id="entry-item"
              className="select"
              value={itemId}
              onChange={(event) => {
                setItemId(event.target.value);
                const selected = (items.data ?? []).find((item) => String(item.id) === event.target.value);
                setPoints(selected?.fixedPoints != null ? String(selected.fixedPoints) : '');
              }}
              data-testid="select-point-item"
            >
              <option value="">사유 직접 입력</option>
              {itemGroups.map(([label, group]) => group.length > 0 && <optgroup key={label} label={label}>
                {group.map((item) => <option key={item.id} value={item.id}>
                  {item.name + (elementaryPenalty ? ' · 1점' : item.fixedPoints != null ? ' · ' + item.fixedPoints + '점' : '')}
                </option>)}
              </optgroup>)}
            </select>
            {itemNeedle && <span className="record-meta" role="status">{matchingItems.length ? `검색 결과 ${matchingItems.length}개` : '일치하는 항목이 없습니다.'}</span>}
          </div>

          {!itemId && <div className="field full">
            <label htmlFor="entry-custom-item">사유</label>
            <input id="entry-custom-item" className="input" required maxLength={80} value={customItem} onChange={(event) => setCustomItem(event.target.value)} placeholder={negative ? '벌점 사유를 입력하세요' : '상점 사유를 입력하세요'} data-testid="input-point-custom-item" />
          </div>}

          <div className="field">
            <label htmlFor="entry-points">점수</label>
            <input id="entry-points" className="input" type="number" min="1" max="100" required readOnly={elementaryPenalty} value={entryPoints} onChange={(event) => setPoints(event.target.value)} data-testid="input-point-value" />
          </div>

          <div className="field">
            <label htmlFor="entry-date">발생일</label>
            <input id="entry-date" className="input" type="date" required value={recordedAt} onChange={(event) => {
              setRecordedAt(event.target.value);
              if (event.target.value > today()) setReflectionSubmitted(false);
            }} data-testid="input-point-date" />
            <span className="record-meta">과거·오늘·미래 날짜 모두 입력 가능합니다. 미래 기록은 즉시 저장되지만 발생일부터 상벌점 및 반성문 판정에 반영됩니다.</span>
            {recordedAt > today() && <span className="record-meta" role="status" data-testid="notice-future-point">예정 기록 · {dateLabel(recordedAt)}부터 점수가 적용됩니다.</span>}
          </div>

          <div className="side-note field full">
            기록자 <strong>{admin?.displayName ?? '로그인 관리자'}</strong> · 실제 작성자 ID는 로그인 계정으로 자동 저장됩니다.
          </div>

          <label className="check-row field full">
            <input type="checkbox" checked={continuousMode} onChange={(event) => setContinuousMode(event.target.checked)} data-testid="checkbox-continuous-entry" />
            연속 입력 모드 — 저장 후 항목·점수·날짜를 유지
          </label>

          {negative && !bulk && <label className="check-row field full">
            <input type="checkbox" checked={recordedAt <= today() && reflectionSubmitted} disabled={recordedAt > today()} onChange={(event) => setReflectionSubmitted(event.target.checked)} data-testid="checkbox-reflection-submitted" />
            같은 날 반성문 제출 완료
          </label>}
        </fieldset>

        <div className="modal-actions">
          <button className="btn btn-primary" disabled={saving || !entryPoints || (!selectedItem && !customItem.trim()) || (bulk ? !groupReady : !selectedStudent?.coreStudentId)} data-testid="button-submit-point">
            {checkingGroup ? '중복 확인 중' : saving ? '저장 중' : bulk ? `단체 ${negative ? '벌점' : '상점'} 기록` : (negative ? '벌점' : '상점') + ' 기록 + 다음 학생'}
          </button>
        </div>
      </form>

      <div>
        {negative && admin?.role === 'SEONDO' &&
          <PenaltyGroups key={admin.userId} initialDay={recordedAt || today()} saving={saving} />}
        <div className="card card-pad">
          <div className="eyebrow">빠른 입력</div>
          <h2 className="section-title" style={{ marginTop: 10 }}>같은 사유로 연속 입력</h2>
          <p className="subheading" style={{ marginTop: 12 }}>
            같은 사유가 반복되면 항목과 점수는 그대로 두고 학생 이름만 검색해서 연속 저장하세요.
          </p>
          <div className="side-note" style={{ marginTop: 24 }}>
            검색 결과가 한 명뿐이면 Enter로 바로 선택할 수 있습니다. 저장 후에는 학생 검색창으로 포커스가 돌아옵니다.
          </div>
        </div>

        {recentEntries.length > 0 && <div className="card card-pad" style={{ marginTop: 18 }}>
          <div className="eyebrow">이번 입력 세션</div>
          <h2 className="section-title" style={{ marginTop: 10 }}>최근 저장</h2>
          <div className="activity-list" style={{ marginTop: 16 }}>
            {recentEntries.map((entry) => <div className="activity-row" key={entry.id}>
              <div className="activity-mark"><Check size={15} /></div>
              <div>
                <div className="activity-label">{entry.student}</div>
                <div className="record-meta">{entry.item + ' · ' + (negative ? '-' : '+') + entry.points + '점 · ' + dateLabel(entry.recordedAt)}{entry.recordedAt > today() && ' · 예정'}</div>
              </div>
              <button type="button" className="btn btn-outline" disabled={undo.isPending} onClick={() => undo.mutate({ id: entry.id }, { onSuccess: () => { setRecentEntries(rows => rows.filter(r => r.id !== entry.id)); notify(entry.student + ' 기록을 취소했습니다.'); }, onError: e => notify(errText(e), 'error') })}>취소</button>
            </div>)}
          </div>
        </div>}
      </div>
    </div>
  </div>;
}

function ReflectionsPage() {
  const currentDay = today();
  const notice = useSeondoNotice(currentDay);
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const { admin } = useAuth();
  const [nameSearch, setNameSearch] = useState('');
  const nameInput = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<ReflectionListFilter>(() => {
    const view = new URLSearchParams(window.location.search).get('view');
    return view === 'TODAY' || view === 'MISSING' || view === 'DOUBLE' || view === 'SUBMITTED' ? view : 'ALL';
  });
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  const [editingGroups, setEditingGroups] = useState<ReflectionGroupSettings | null>(null);
  const groupSettings = useReflectionGroups();
  const reflections = useListReflections(notice.data);
  const update = useUpdateReflection();

  if (reflections.isLoading || groupSettings.isLoading) return <LoadingState />;
  const refresh = () => { reflections.refetch(); notice.refetch(); };
  const error = reflections.error ?? notice.error;
  if (!reflections.data) return <ErrorState error={reflections.error} retry={() => reflections.refetch()} />;
  const noticeReady = Boolean(notice.data && !notice.error);

  const filterLabels: Array<[ReflectionListFilter, string]> = [
    ['ALL', '전체 기록'], ['TODAY', '오늘 대상'], ['MISSING', '미제출 전체'],
    ['DOUBLE', '2배 제출 대상'], ['SUBMITTED', '제출 완료'],
  ];
  const groups = groupSettings.data?.groups ?? defaultReflectionGroups;
  const visibleGroups = groups.filter(group => group.grades.some(grade => matchesDisciplineScope(grade, admin?.disciplineScope)));
  const selectedGroup = visibleGroups.find(group => group.name === groupFilter);
  const activeGroup = selectedGroup ?? (visibleGroups.length === 1 ? visibleGroups[0] : null);
  const scopedReflections = (reflections.data ?? []).filter(reflection =>
    matchesDisciplineScope(reflection.grade, admin?.disciplineScope)
    && (!selectedGroup || selectedGroup.grades.includes(reflection.grade))
  );
  const isManagedToday = Boolean(notice.data?.managed_date);
  const nameQuery = noticeReady ? normalizeReflectionName(nameSearch) : '';
  const selectedFilter = noticeReady ? filter : 'SUBMITTED';
  const rows = scopedReflections.filter(reflection =>
    reflectionMatchesFilter(reflection, nameQuery ? 'MISSING' : selectedFilter, currentDay, isManagedToday)
    && (!nameQuery || normalizeReflectionName(reflection.studentName).includes(nameQuery)));
  const filterDescription: Record<ReflectionListFilter, string> = {
    ALL: '현재 재학생의 반성문 기록을 모두 표시합니다. 상점으로 면제된 0페이지 항목은 제외합니다.',
    TODAY: '오늘 공지에 포함된 미제출 건입니다. 이전 공지에서 이월된 2배 대상도 포함됩니다.',
    MISSING: '날짜와 무관하게 아직 제출하지 않은 모든 건입니다. 2배 제출 대상도 포함됩니다.',
    DOUBLE: '첫 번째 제출 마감이 지나 2배 분량을 제출해야 하는 미완료 건입니다.',
    SUBMITTED: '제출 완료 기록입니다. 마감 후 제출한 건은 2배 제출 완료로 표시합니다.',
  };

  function submissionButton(reflection: Reflection) {
    const label = reflection.submitted ? '미제출로' : reflection.status === 'DOUBLE' ? '2배 제출 완료' : '제출 완료';
    return <button type="button" className="btn btn-outline" disabled={update.isPending || Boolean(error) || !noticeReady}
      aria-label={`${reflection.studentName} · ${reflection.item} · ${dateLabel(reflection.recordedAt)} · ${label}`}
      data-testid={'button-toggle-reflection-' + reflection.id}
      onClick={() => update.mutate({ id: reflection.id, data: { submitted: !reflection.submitted } }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['reports', 'daily-notice'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['students'] });
          notify(`${reflection.studentName} · ${reflection.submitted ? '미제출로 변경했습니다.' : label + '로 처리했습니다.'}`);
          if (nameQuery && nameInput.current?.value === nameSearch) {
            nameInput.current.focus();
            nameInput.current.select();
          }
        },
        onError: (error) => notify(errText(error), 'error'),
      })}
    >{label}</button>;
  }

  return <div>
    <PageHeader
      eyebrow="반성문 관리"
      title="반성문 대상자"
      copy={notice.data?.active
        ? '유효한 상점은 벌점이 낮은 항목부터 차감합니다. 게시한 날 중고등 17시, 게시 후 다음 등교일 초등 08:20까지 제출합니다.'
        : '벌점 부과 시 NET이 음수인 건이 대상입니다. 당일 상점으로 기한 내 NET이 0 이상이 되면 면제됩니다. 초등 마감은 다음 등교일 08:20, 중고등 기본 마감은 당일 17시입니다.'}
    />
    {!noticeReady && <p role="status" className="muted">오늘 공지 {notice.isFetching ? '확인 중입니다.' : '조회를 완료하지 못했습니다.'} 제출 완료 기록을 확인할 수 있습니다. {!notice.isFetching && <button type="button" className="btn btn-outline" onClick={() => notice.refetch()}>공지 다시 불러오기</button>}</p>}
    {reflections.error && <p role="status" className="muted">반성문 목록을 갱신하지 못했습니다. <button type="button" className="btn btn-outline" onClick={refresh}>다시 불러오기</button></p>}

    <div className="card card-pad" style={{ marginTop: 30 }}>
      <div className="section-row" style={{ marginTop: 0 }}>
        <div>
          <div className="eyebrow">학년 그룹</div>
          <p className="record-meta">그룹은 담당 학년 안에서 목록을 나눠 보여줍니다.</p>
          <div className="tab-row" role="group" aria-label="반성문 학년 그룹" style={{ marginTop: 10 }}>
            {(admin?.disciplineScope === 'ALL' || visibleGroups.length > 1) &&
              <button type="button" className={'tab ' + (!selectedGroup ? 'active' : '')}
                aria-pressed={!selectedGroup} onClick={() => setGroupFilter(null)}>
                {admin?.disciplineScope === 'ALL' ? '전체 학년' : '담당 학년 전체'}
              </button>}
            {visibleGroups.map(group => <button key={group.name} type="button"
              className={'tab ' + (activeGroup === group ? 'active' : '')} aria-pressed={activeGroup === group}
              onClick={() => setGroupFilter(group.name)}>{group.name}</button>)}
          </div>
        </div>
        {admin?.isLead && groupSettings.data && <button type="button" className="btn btn-outline"
          aria-expanded={Boolean(editingGroups)} aria-controls="reflection-group-settings"
          onClick={() => setEditingGroups(editingGroups ? null : groupSettings.data ?? null)}>그룹 설정</button>}
      </div>
      {groupSettings.isError && <p className="muted" role="status">그룹 설정을 불러오지 못해 기본 그룹을 표시합니다.
        <button className="btn btn-outline" type="button" onClick={() => groupSettings.refetch()}>다시 불러오기</button>
      </p>}
      {editingGroups && <ReflectionGroupSettingsForm settings={editingGroups}
        onClose={() => setEditingGroups(null)} onSave={() => {
          setGroupFilter(null);
          setEditingGroups(null);
          notify('반성문 그룹 설정을 저장했습니다.');
        }} />}

      <div className="field reflection-name-search">
        <label htmlFor="reflection-name-search">미제출 반성문 찾기</label>
        <div className="search-box">
          <Search size={16} aria-hidden="true" />
          <input id="reflection-name-search" ref={nameInput} className="input" type="search" lang="ko"
            placeholder="학생 이름 검색" autoComplete="off" value={nameSearch} disabled={!noticeReady}
            onChange={event => setNameSearch(event.target.value)} data-testid="input-reflection-name-search" />
        </div>
      </div>

      {nameQuery ? <>
        <p className="record-meta" role="status">{rows.length ? `미제출 ${rows.length}건` : '이 이름으로 찾은 미제출 반성문이 없습니다.'}</p>
        {rows.length > 0 && <ul className="reflection-name-results">
          {rows.map(reflection => <li key={reflection.id} data-testid={'row-reflection-' + reflection.id}>
            <div>
              <strong>{reflection.studentName}</strong>
              <div className="record-meta">{dateLabel(reflection.recordedAt)} · {reflection.item} · {(reflection.reflectionPages ?? 0) * (isDoubleReflection(reflection) ? 2 : 1)}페이지</div>
            </div>
            {submissionButton(reflection)}
          </li>)}
        </ul>}
      </> : <>
      <div className="tab-row" style={{ marginTop: 18 }}>
        {filterLabels.map(([value, label]) => <button
          key={value}
          className={'tab ' + (selectedFilter === value ? 'active' : '')}
          disabled={!noticeReady && value !== 'SUBMITTED'}
          onClick={() => setFilter(value)}
          data-testid={'button-reflection-filter-' + value.toLowerCase()}
        >{label} <span className="muted">{noticeReady || value === 'SUBMITTED' ? scopedReflections.filter(row => reflectionMatchesFilter(row, value, currentDay, isManagedToday)).length : '—'}</span></button>)}
      </div>
      <p className="record-meta" style={{ marginTop: 10 }} data-testid="reflection-filter-explanation">{filterDescription[selectedFilter]}</p>

      {rows.length === 0 ? <EmptyState title="해당 반성문이 없습니다" copy="선택한 담당 범위와 상태에 맞는 반성문이 없습니다." /> : <div className="table-wrap reflections-table-wrap">
        <table className="data-table reflections-table">
          <colgroup><col className="reflection-col-student" /><col className="reflection-col-reason" /><col className="reflection-col-points" /><col className="reflection-col-pages" /><col className="reflection-col-date" /><col className="reflection-col-deadline" /><col className="reflection-col-status" /><col className="reflection-col-action" /></colgroup>
          <thead><tr><th>학생 · 학년 그룹</th><th>벌점 항목</th><th>벌점</th><th>페이지</th><th>발생일</th><th>제출기한</th><th>상태</th><th>조치</th></tr></thead>
          <tbody>{rows.map((reflection) => <tr key={reflection.id} data-testid={'row-reflection-' + reflection.id}>
            <td><div className="reflection-identity"><Link className="table-link" href={'/students/' + reflection.coreStudentId} data-testid={'link-reflection-student-' + reflection.id}>{reflection.studentName}</Link><span className="reflection-grade">G{reflection.grade} · {groups.find(group => group.grades.includes(reflection.grade))?.name ?? '학년 그룹 없음'}</span></div></td>
            <td><span className="reflection-reason" title={reflection.item}>{reflection.item}</span></td>
            <td className="weight-number danger-text reflection-numeric">{reflection.points}</td>
            <td className="reflection-numeric">{reflection.reflectionPages === null ? '—' : reflection.reflectionPages * (isDoubleReflection(reflection) ? 2 : 1)}</td>
            <td className="muted reflection-nowrap">{dateLabel(reflection.recordedAt)}</td>
            <td className="muted reflection-nowrap" title={reflection.deadlineChangeReason ? '연장 사유: ' + reflection.deadlineChangeReason : undefined}>{dateTimeLabel(reflection.actionDueAt)}</td>
            <td className="reflection-nowrap"><span title={reflection.submittedAt ? '제출 ' + dateTimeLabel(reflection.submittedAt) : undefined} className={'pill ' + (reflection.status === 'SUBMITTED' ? 'pill-positive' : reflection.status === 'DOUBLE' ? 'pill-negative' : 'pill-warning')}>{reflection.status === 'SUBMITTED' ? (isDoubleReflection(reflection) ? '2배 제출 완료' : '제출 완료') : reflection.status === 'DOUBLE' ? '2배 대상' : '미제출'}</span></td>
            <td><div className="reflection-action">{submissionButton(reflection)}</div></td>
          </tr>)}</tbody>
        </table>
      </div>}
      </>}
    </div>
  </div>;
}


function ReportsPage() {
  const { admin } = useAuth();
  const notify = useContext(NoticeContext);
  const [mode, setMode] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [noticeDate, setNoticeDate] = useState(today());
  const [noticeText, setNoticeText] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [settlementPeriod, setSettlementPeriod] = useState('');
  const currentDay = today();
  const notice = useSeondoNotice(mode === 'DAILY' ? noticeDate : currentDay);
  const noticeAction = useSeondoNoticeAction();
  const managedDate = Boolean(notice.data?.managed_date);
  const finalizedReport = mode !== 'DAILY' && Boolean(notice.data?.active);
  const settlement = useSeondoSettlement(mode === 'MONTHLY' ? 'MONTHLY' : 'WEEKLY',
    settlementPeriod ? (mode === 'MONTHLY' ? settlementPeriod + '-01' : settlementPeriod) : null,
    finalizedReport && Boolean(admin?.isLead));
  const todayNotice = mode === 'DAILY' && noticeDate === currentDay;
  const noticeSelection = notice.data
    ? selectNoticeForDay(notice.data, mode === 'DAILY' ? noticeDate : currentDay, todayNotice)
    : null;
  const batch = noticeSelection?.valid ? notice.data?.batch : null;
  const actionTitle = batch ? '게시 확정' : '출력 마감 확정';
  const previewMode = Boolean(noticeSelection?.preview);
  const blockedByDraft = todayNotice ? notice.data?.blocked_by_unpublished_day : null;

  const legacyDaily = mode === 'DAILY' && notice.isSuccess && !managedDate;
  const needsCurrentLegacyNotice = legacyDaily && !todayNotice;
  const currentLegacyNotice = useSeondoNotice(currentDay, needsCurrentLegacyNotice);
  const daily = useListReflections(todayNotice ? notice.data : currentLegacyNotice.data, legacyDaily);
  const weekly = useWeeklyDisciplineReport(mode === 'WEEKLY' && notice.isSuccess && !finalizedReport && Boolean(admin?.isLead));

  const reportQuery = mode === 'DAILY' ? (managedDate ? notice : daily) : finalizedReport ? settlement : weekly;
  const loading = notice.isLoading || reportQuery.isLoading || (needsCurrentLegacyNotice && currentLegacyNotice.isLoading)
    || (mode === 'DAILY' && notice.isSuccess && !noticeSelection?.valid);
  const error = notice.error ?? reportQuery.error ?? (needsCurrentLegacyNotice ? currentLegacyNotice.error : null);
  const printingBlocked = loading || Boolean(error) || !noticeSelection?.valid || notice.isFetching || reportQuery.isFetching
    || (needsCurrentLegacyNotice && currentLegacyNotice.isFetching);
  const retry = () => {
    if (notice.isError || reportQuery === notice) notice.refetch();
    else if (needsCurrentLegacyNotice && currentLegacyNotice.isError) currentLegacyNotice.refetch();
    else reportQuery.refetch();
  };

  const scopeMatchesGrade = (grade: number) =>
    admin?.disciplineScope == null
    || admin.disciplineScope === 'ALL'
    || (admin.disciplineScope === 'ELEMENTARY' && grade >= 1 && grade <= 6)
    || (admin.disciplineScope === 'MIDDLE' && grade >= 7 && grade <= 8)
    || (admin.disciplineScope === 'HIGH' && grade >= 9 && grade <= 12);

  const dailyRows = (managedDate
    ? (noticeSelection?.entries ?? []).map(row => ({
      id: row.reflection_id, studentName: row.student_name, grade: row.grade, homeroom: row.homeroom,
      item: row.item, recordedAt: row.occurred_on, pages: row.pages, double: row.is_double, dueAt: row.due_at,
    }))
    : (daily.data ?? []).filter(row => reflectionIsOnNotice(row, noticeDate, currentDay)).map(row => ({
      id: row.id, studentName: row.studentName, grade: row.grade, homeroom: row.homeroom,
      item: row.item, recordedAt: row.recordedAt,
      pages: row.reflectionPages === null ? null : row.reflectionPages * (row.status === 'DOUBLE' ? 2 : 1),
      double: row.status === 'DOUBLE', dueAt: row.actionDueAt,
    }))).filter(row => scopeMatchesGrade(row.grade));
  const weeklyRows = admin?.isLead ? (weekly.data ?? []) : [];

  const classOptions = useMemo(() => {
    const labels = new Set<string>();
    const source = mode === 'DAILY' ? dailyRows : finalizedReport ? settlement.data?.students ?? [] : weeklyRows;
    source.forEach((row) => labels.add(row.homeroom ?? ('G' + row.grade)));
    return Array.from(labels).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  }, [mode, dailyRows, weeklyRows, finalizedReport, settlement.data]);

  const filteredDaily = useMemo(() => dailyRows.filter((row) => {
    const label = row.homeroom ?? ('G' + row.grade);
    return classFilter === 'ALL' || classFilter === label;
  }), [dailyRows, classFilter]);

  const weeklyTargets = useMemo(() => weeklyRows.filter((row) => {
    const label = row.homeroom ?? ('G' + row.grade);
    const classMatches = classFilter === 'ALL' || classFilter === label;
    return classMatches && (row.physicalTrainingRequired || row.committeeRequired);
  }), [weeklyRows, classFilter]);

  const dailyGroups = useMemo(() => {
    const grouped = new Map<string, typeof dailyRows>();
    filteredDaily.forEach((row) => {
      const key = row.homeroom ?? ('G' + row.grade);
      const list = grouped.get(key) ?? [];
      list.push(row);
      grouped.set(key, list);
    });
    return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b, 'ko', { numeric: true }));
  }, [filteredDaily]);

  const weeklyGroups = useMemo(() => {
    const grouped = new Map<string, WeeklyDisciplineReport[]>();
    weeklyTargets.forEach((row) => {
      const key = row.homeroom ?? ('G' + row.grade);
      const list = grouped.get(key) ?? [];
      list.push(row);
      grouped.set(key, list);
    });
    return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b, 'ko', { numeric: true }));
  }, [weeklyTargets]);

  const resetClassIfMissing = (nextMode: typeof mode) => {
    setMode(nextMode);
    setClassFilter('ALL');
    setSettlementPeriod('');
  };

  const weekStart = weeklyRows[0]?.weekStart ?? null;
  const settlementLabel = weeklyRows.find((row) => row.settlementPeriodLabel)?.settlementPeriodLabel ?? '열린 정산기간 없음';

  return <div className="report-page">
    <div className="screen-only">
      <PageHeader
        eyebrow="통지 · 보고"
        title="공지·출력"
        copy={notice.data?.active ? '일일 반성문 공지와 확정된 주간·월간 결산을 조회합니다.' : '오늘 발생하거나 마감되는 반성문과 이전 날짜에서 이월된 2배 제출 대상을 공지합니다.'}
        action={<button className="btn btn-primary" disabled={printingBlocked || (mode === 'DAILY' && managedDate && !batch)} onClick={() => window.print()} data-testid="button-print-report"><Printer size={15} /> 인쇄</button>}
      />

      {mode === 'DAILY' && (notice.data?.pending_after_cutoff_count ?? 0) > 0 && <p className="subheading">
        출력 마감 이후 접수된 미제출 반성문 {notice.data?.pending_after_cutoff_count}건은 반성문 대상자에서 확인할 수 있으며, 다음 공지에 포함됩니다.
      </p>}

      <div className="card card-pad report-controls" style={{ marginTop: 28 }}>
        <div className="tab-row">
          <button className={'tab ' + (mode === 'DAILY' ? 'active' : '')} onClick={() => resetClassIfMissing('DAILY')} data-testid="button-report-daily">일일 반별 공지</button>
          {admin?.isLead && <button className={'tab ' + (mode === 'WEEKLY' ? 'active' : '')} onClick={() => resetClassIfMissing('WEEKLY')} data-testid="button-report-weekly">주간 정산 보고</button>}
          {admin?.isLead && notice.data?.active && <button className={'tab ' + (mode === 'MONTHLY' ? 'active' : '')} onClick={() => resetClassIfMissing('MONTHLY')}>월간 징계 결산</button>}
        </div>

        <div className="filter-bar" style={{ marginTop: 18 }}>
          {mode === 'DAILY' && <div className="field">
            <label htmlFor="notice-date">공지 날짜</label>
            <input id="notice-date" className="input" type="date" value={noticeDate} onChange={(event) => { setNoticeDate(event.target.value); setClassFilter('ALL'); }} data-testid="input-notice-date" />
          </div>}
          {finalizedReport && <div className="field">
            <label htmlFor="settlement-period">{mode === 'MONTHLY' ? '결산 월' : '결산 주의 날짜'}</label>
            <input id="settlement-period" className="input" type={mode === 'MONTHLY' ? 'month' : 'date'}
              value={settlementPeriod} onChange={event => { setSettlementPeriod(event.target.value); setClassFilter('ALL'); }} />
          </div>}
          <div className="field">
            <label htmlFor="report-class">학년 / 반</label>
            <select id="report-class" className="select" value={classFilter} onChange={(event) => setClassFilter(event.target.value)} data-testid="select-report-class">
              <option value="ALL">전체</option>
              {classOptions.map((label) => <option key={label} value={label}>{label}</option>)}
            </select>
          </div>
        </div>
        {mode === 'DAILY' && managedDate && !loading && !error && <div className="section-row">
          <div>
            {blockedByDraft && !batch && <p className="muted" role="status" data-testid="notice-unpublished-draft-warning">
              {blockedByDraft} 미게시 초안은 이전 날짜 기록으로 보관됩니다. 오늘 출력 마감 및 게시는 독립적으로 진행할 수 있습니다.
            </p>}
            {batch ? <p className="muted">출력 마감 {dateTimeLabel(batch.cutoff_at)}
              {batch.published_at ? ' · 게시 ' + dateTimeLabel(batch.published_at) : ' · 게시 대기'}
            </p> : previewMode
              ? <p className="muted" data-testid="notice-preview-status">
                실시간 미리보기 {dailyRows.length}건 · 출력 전 <strong>출력 마감 확정</strong> 필요.
                상점 상쇄를 반영한 분량입니다. 출력 마감 뒤에도 당일 벌점 취소로 분량이 줄어들 수 있습니다.
              </p>
              : <p className="muted">해당 날짜의 확정된 공지가 없습니다.</p>}
            {todayNotice && batch && !batch.published_at && <p className="muted">명단을 인쇄해 게시한 뒤 게시를 확정해 주세요.</p>}
          </div>
          {todayNotice && admin?.isLead && !batch?.published_at &&
            <button className="btn btn-outline" disabled={printingBlocked || !canFinalizeDailyNotice(notice.data, noticeDate, currentDay, Boolean(admin?.isLead), noticeAction.isPending)} onClick={() => {
              if (batch && !window.confirm('게시판에 이 명단을 게시했나요?')) return;
              noticeAction.mutate(Boolean(batch), {
                onSuccess: () => notify(batch ? '공지 게시를 확정했습니다.' : '출력 마감 시각을 확정했습니다.'),
                onError: error => notify(errText(error), 'error'),
              });
            }}>{actionTitle}</button>}
        </div>}
      </div>
    </div>

    {error ? <div className="screen-only"><ErrorState error={error} retry={retry} /></div>
      : loading ? <div className="screen-only"><LoadingState /></div>
      : noticeSelection?.valid && <>
    <div className="screen-only field" style={{ margin: '20px 0' }}><label htmlFor="report-note">함께 출력할 안내문</label><textarea id="report-note" className="input" rows={4} maxLength={2000} value={noticeText} onChange={e => setNoticeText(e.target.value)} placeholder="제출 장소·준비물·추가 안내를 입력하세요." /></div>
    <section className={'print-sheet' + (printingBlocked ? ' screen-only' : '')} data-testid="print-sheet">
      <header className="print-header">
        <div>
          <div className="print-kicker">DISCIPLE INTERNATIONAL CHRISTIAN SCHOOL</div>
          <h1>{mode === 'DAILY' ? '생활지도 일일 공지' : mode === 'MONTHLY' ? '월간 징계 결산' : '주간 생활지도 정산 보고'}</h1>
        </div>
        <div className="print-meta">
          {mode === 'DAILY'
            ? <><strong>{noticeDate}</strong><span>{classFilter === 'ALL' ? '전체 반' : classFilter}</span></>
            : finalizedReport ? <strong>{settlement.data?.period_start ?? ''}</strong>
            : <><strong>{weekStart ? dateLabel(weekStart) + ' 시작 주간' : '이번 주'}</strong><span>{settlementLabel}</span></>}
        </div>
      </header>

      {noticeText.trim() && <p className="print-notice-text" style={{ whiteSpace: 'pre-wrap' }}>{noticeText}</p>}
      {mode === 'DAILY' ? <>
        {previewMode && <p className="muted" data-testid="notice-preview-disclaimer">
          실시간 반성문 대상 명단입니다. 출력 마감 뒤에도 당일 벌점 취소로 분량이 줄어들 수 있습니다.
        </p>}
        <div className="print-summary">
          <span>오늘 반성문 미제출 <strong>{filteredDaily.filter((row) => !row.double).length}</strong>건</span>
          <span>2배 제출 대상 <strong>{filteredDaily.filter((row) => row.double).length}</strong>건</span>
          <span>총 제출 필요 <strong>{filteredDaily.length}</strong>건</span>
        </div>

        {dailyGroups.length === 0 ? <div className="print-empty">{previewMode ? '현재 입력된 미확정 반성문 후보가 없습니다.' : '선택한 날짜/반에 미제출 반성문 또는 2배 제출 대상이 없습니다.'}</div> :
          dailyGroups.map(([className, rows]) => {
            return <section className="print-group" key={className}>
              <h2>{className}</h2>
              <table className="print-table">
                <thead><tr>
                  <th style={{ width: '13%' }}>이름</th>
                  <th style={{ width: '13%' }}>처분</th>
                  <th>사유</th>
                  <th style={{ width: '10%' }}>발생일</th>
                  <th style={{ width: '15%' }}>반성문 페이지 수</th>
                  <th style={{ width: '23%' }}>기한</th>
                </tr></thead>
                <tbody>{rows.map((row) => {
                  const { double, pages } = row;
                  return <tr key={row.id}>
                    <td><strong>{row.studentName}</strong></td>
                    <td><span className={'print-reflection-status ' + (double ? 'print-reflection-status-double' : 'print-reflection-status-missing')}>
                      {double ? '2배제출' : '반성문'}
                    </span></td>
                    <td>{row.item}</td>
                    <td className="print-date">{row.recordedAt.slice(5).split('-').map(Number).join('/')}</td>
                    <td className="print-pages">{pages ?? '—'}</td>
                    <td>{previewMode && !double ? '예정 · ' + dateTimeLabel(row.dueAt) : dateTimeLabel(row.dueAt)}</td>
                  </tr>;
                })}</tbody>
              </table>
            </section>;
          })}
      </> : finalizedReport ? <SeondoSettlementRows report={settlement.data} weekly={mode === 'WEEKLY'} homeroom={classFilter} /> : <>
        <div className="print-summary">
          <span>체력훈련 대상 <strong>{weeklyTargets.filter((row) => row.physicalTrainingRequired).length}</strong>명</span>
          <span>징계위원회 대상 <strong>{weeklyTargets.filter((row) => row.committeeRequired).length}</strong>명</span>
        </div>

        {weeklyGroups.length === 0 ? <div className="print-empty">현재 주간 정산 대상자가 없습니다.</div> :
          weeklyGroups.map(([className, rows]) => {
            return <section className="print-group" key={className}>
              <h2>{className}</h2>
              <table className="print-table">
                <thead><tr><th>학생</th><th>벌점 횟수</th><th>주간 상점</th><th>주간 벌점</th><th>주간 상벌NET</th><th>누적NET</th><th>판정</th></tr></thead>
                <tbody>{rows.map((row) => <tr key={row.studentId}>
                  <td><strong>{row.studentName}</strong></td>
                  <td>{row.penaltyIncidentCount}</td>
                  <td>+{row.weeklyPositivePoints}</td>
                  <td>−{row.weeklyPenaltyPoints}</td>
                  <td><strong>{row.weeklyPositivePoints - row.weeklyPenaltyPoints}</strong></td>
                  <td>{row.settlementPositivePoints - row.settlementPenaltyPoints}</td>
                  <td>
                    {row.physicalTrainingRequired && <div><strong>체력훈련</strong>{row.physicalTrainingReasons.length > 0 && <div className="print-sub">사유: {row.physicalTrainingReasons.join(' · ')}</div>}</div>}
                    {row.committeeRequired && <div>징계위원회</div>}
                  </td>
                </tr>)}</tbody>
              </table>
            </section>;
          })}
      </>}

      <footer className="print-footer">
        <span>다니엘의 저울 · DICS 생활지도</span>
        <span>출력 시각 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date())}</span>
      </footer>
    </section>
    </>}
  </div>;
}

function CoreSetupPage() {
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const status = useCoreSetupStatus();
  const readiness = useCoreMigrationReadiness();
  const disciplineFk = useDisciplineCoreFkReadiness();
  const calcParity = useDisciplineCoreCalcParity();
  const cutoverStatus = useDisciplineCoreCutoverStatus();
  const summaryParity = useStudentSummaryCoreParity();
  const studentReadiness = useCoreStudentReadiness();
  const grade9 = useGrade9Assignments();
  const initializeTerm = useInitializeCurrentAcademicTerm();
  const assignGrade9 = useAssignCurrentGrade9Section();

  const [termCode, setTermCode] = useState('2026-FALL');
  const [termName, setTermName] = useState('2026 Fall');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [search, setSearch] = useState('');

  const refreshCore = () => {
    queryClient.invalidateQueries({ queryKey: getCoreSetupStatusQueryKey() });
    queryClient.invalidateQueries({ queryKey: getCoreMigrationReadinessQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDisciplineCoreFkReadinessQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDisciplineCoreCalcParityQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDisciplineCoreCutoverStatusQueryKey() });
    queryClient.invalidateQueries({ queryKey: getStudentSummaryCoreParityQueryKey() });
    queryClient.invalidateQueries({ queryKey: getCoreStudentReadinessQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGrade9AssignmentsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDisciplineRosterQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
  };

  const submitTerm = (event: FormEvent) => {
    event.preventDefault();
    if (!termCode.trim() || !termName.trim() || !startsOn || !endsOn) return;

    const confirmed = window.confirm(
      '현재 학기를 생성하고 G9을 제외한 활성 학생을 현재 학년 기준으로 자동 배정할까요? G9은 A/B를 별도로 확인 배정합니다.'
    );
    if (!confirmed) return;

    initializeTerm.mutate({
      code: termCode.trim(),
      name: termName.trim(),
      startsOn,
      endsOn,
    }, {
      onSuccess: (result) => {
        refreshCore();
        notify(
          'Core 학기 생성 완료 · 반 ' + result.classes_created
          + '개 생성 · 학생 ' + result.enrollments_created
          + '명 자동 배정 · G9 ' + result.grade9_pending + '명 확인 필요'
        );
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  const assign = (coreStudentId: string, section: 'A' | 'B', studentName: string) => {
    assignGrade9.mutate({ coreStudentId, section }, {
      onSuccess: () => {
        refreshCore();
        notify(studentName + ' → G9-' + section + ' 배정 완료');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  if (status.isLoading || readiness.isLoading || disciplineFk.isLoading || calcParity.isLoading || cutoverStatus.isLoading || summaryParity.isLoading || studentReadiness.isLoading || grade9.isLoading) return <LoadingState />;
  if (status.isError || readiness.isError || disciplineFk.isError || calcParity.isError || cutoverStatus.isError || summaryParity.isError || studentReadiness.isError || grade9.isError) {
    return <ErrorState
      error={status.error ?? readiness.error ?? disciplineFk.error ?? calcParity.error ?? cutoverStatus.error ?? summaryParity.error ?? studentReadiness.error ?? grade9.error}
      retry={() => { status.refetch(); readiness.refetch(); disciplineFk.refetch(); calcParity.refetch(); cutoverStatus.refetch(); summaryParity.refetch(); studentReadiness.refetch(); grade9.refetch(); }}
    />;
  }

  const current = status.data;
  const core = readiness.data;
  const discipline = disciplineFk.data;
  const calculations = calcParity.data;
  const cutover = cutoverStatus.data;
  const summary = summaryParity.data;
  const cutoverReady = Boolean(cutover?.cutoverCompleted);
  const readinessRows = studentReadiness.data ?? [];
  const readyStudents = readinessRows.filter((row) => row.readinessStatus === 'READY').length;
  const partialStudents = readinessRows.filter((row) => row.readinessStatus === 'PARTIAL').length;
  const coreOnlyStudents = readinessRows.filter((row) => row.readinessStatus === 'CORE_ONLY').length;
  const pendingRows = readinessRows.filter((row) => row.readinessStatus !== 'READY');
  const needle = search.trim().toLowerCase();
  const grade9Rows = (grade9.data ?? []).filter((row) =>
    !needle || row.studentName.toLowerCase().includes(needle)
  );

  return <div>
    <PageHeader
      eyebrow="DICS Core provisioning"
      title="Core 설정"
      copy="학생 Identity·학번·Auth·학기/반 연결 상태를 수치로 추적하고, 검증된 정보만 단계적으로 보강합니다."
    />

    {core && <div className="metric-grid" style={{ marginTop: 28 }}>
      <div className="card metric-card">
        <div className="metric-label">Core Identity</div>
        <div className="metric-value">{core.danielBridgeCount}/{core.activeStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>Daniel 활성 학생 연결</div>
      </div>
      <div className="card metric-card">
        <div className="metric-label">학번 연결</div>
        <div className="metric-value">{core.studentNoAssigned}/{core.activeStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>SP / 학교 공통 student_no</div>
      </div>
      <div className="card metric-card">
        <div className="metric-label">Core Auth</div>
        <div className="metric-value">{core.authLinked}/{core.activeStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>DICS Core 프로젝트 로그인</div>
      </div>
      <div className="card metric-card">
        <div className="metric-label">외부 Auth</div>
        <div className="metric-value">{core.externalAuthLinked}/{core.activeStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>SP 등 legacy 프로젝트 identity</div>
      </div>
      <div className="card metric-card">
        <div className="metric-label">현재 학적</div>
        <div className="metric-value">{core.currentEnrollmentCount}/{core.activeStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>current-term enrollment</div>
      </div>
      <div className="card metric-card">
        <div className="metric-label">완전 READY</div>
        <div className={readyStudents === core.activeStudents ? 'metric-value success-text' : 'metric-value'}>{readyStudents}</div>
        <div className="muted" style={{ fontSize: 10 }}>학번 + Auth + 현재 학적</div>
      </div>
    </div>}

    <div className="side-note" style={{ marginTop: 18 }}>
      <strong>현재 전환 상태</strong>
      <span style={{ marginLeft: 10 }}>READY {readyStudents} · PARTIAL {partialStudents} · CORE ONLY {coreOnlyStudents}</span>
      <div style={{ marginTop: 5 }}>
        Core UUID는 학생 identity의 시작점이고, 학번·현재 학적·(Core Auth 또는 검증된 외부 Auth)가 연결되어야 migration 기준 READY가 됩니다. 외부 Auth는 Core Auth와 별도 namespace로 추적합니다.
      </div>
    </div>

    {discipline && <div className="card card-pad" style={{ marginTop: 18 }}>
      <div className="section-row" style={{ marginTop: 0 }}>
        <div>
          <div className="eyebrow">Discipline FK cut-over</div>
          <h2 className="section-title" style={{ marginTop: 8 }}>생활지도 Core UUID 전환 상태</h2>
          <p className="section-copy">
            {cutover?.cutoverCompleted
              ? '원본 생활지도 기록은 canonical Core UUID만 물리 FK로 사용합니다. legacy integer ID는 화면 호환용으로만 계산됩니다.'
              : 'Core UUID 전환 검증이 진행 중입니다.'}
          </p>
        </div>
        <span className={'pill ' + (
          discipline.pointRecordsMismatch === 0
          && discipline.punishmentsMismatch === 0
          && discipline.pointRecordsCoreLinked === discipline.pointRecordsTotal
          && discipline.punishmentsCoreLinked === discipline.punishmentsTotal
            ? 'pill-positive'
            : 'pill-warning'
        )}>
          {discipline.pointRecordsMismatch === 0 && discipline.punishmentsMismatch === 0 ? 'mismatch 0' : '확인 필요'}
        </span>
      </div>

      <div className="metric-grid" style={{ marginTop: 20 }}>
        <div className="card metric-card">
          <div className="metric-label">점수 기록 Core 연결</div>
          <div className="metric-value">{discipline.pointRecordsCoreLinked}/{discipline.pointRecordsTotal}</div>
          <div className="muted" style={{ fontSize: 10 }}>mismatch {discipline.pointRecordsMismatch}</div>
        </div>
        <div className="card metric-card">
          <div className="metric-label">처분 기록 Core 연결</div>
          <div className="metric-value">{discipline.punishmentsCoreLinked}/{discipline.punishmentsTotal}</div>
          <div className="muted" style={{ fontSize: 10 }}>mismatch {discipline.punishmentsMismatch}</div>
        </div>
      </div>

      <div className="metric-grid" style={{ marginTop: 16 }}>
        <div className="card metric-card">
          <div className="metric-label">주간 계산 parity</div>
          <div className={calculations?.weeklyMismatches === 0 ? 'metric-value success-text' : 'metric-value danger-text'}>{calculations?.weeklyMismatches ?? '—'}</div>
          <div className="muted" style={{ fontSize: 10 }}>legacy {calculations?.weeklyLegacyRows ?? 0} / Core {calculations?.weeklyCoreRows ?? 0}</div>
        </div>
        <div className="card metric-card">
          <div className="metric-label">정산 계산 parity</div>
          <div className={calculations?.settlementMismatches === 0 ? 'metric-value success-text' : 'metric-value danger-text'}>{calculations?.settlementMismatches ?? '—'}</div>
          <div className="muted" style={{ fontSize: 10 }}>legacy {calculations?.settlementLegacyRows ?? 0} / Core {calculations?.settlementCoreRows ?? 0}</div>
        </div>
        <div className="card metric-card">
          <div className="metric-label">Student Summary parity</div>
          <div className={summary?.mismatches === 0 ? 'metric-value success-text' : 'metric-value danger-text'}>{summary?.mismatches ?? '—'}</div>
          <div className="muted" style={{ fontSize: 10 }}>legacy {summary?.legacyRows ?? 0} / Core {summary?.coreRows ?? 0}</div>
        </div>
      </div>

      <div className="side-note" style={{ marginTop: 16 }}>
        <strong>{cutoverReady ? 'Core cut-over 완료' : '최종 integer FK 제거 gate'}</strong>
        <span className={'pill ' + (cutoverReady ? 'pill-positive' : 'pill-warning')} style={{ marginLeft: 10 }}>
          {cutoverReady ? 'COMPLETED' : '확인 중'}
        </span>
        <div style={{ marginTop: 5 }}>
          {cutoverReady
            ? '물리 integer FK 제거 완료 · Core UUID NOT NULL · legacy/Core 사전 parity evidence mismatch 0 · 기존 화면 contract는 derived compatibility ID로 유지됩니다.'
            : '모든 기존 record Core 연결 100% · mismatch 0 · 신규 write Core UUID only · legacy/Core 계산 및 summary 결과 동일 조건을 계속 만족할 때만 final cut-over를 진행합니다.'}
        </div>
      </div>
    </div>}

    {!current ? <div className="detail-grid" style={{ marginTop: 30 }}>
      <form className="card card-pad" onSubmit={submitTerm}>
        <div className="eyebrow">Phase 1</div>
        <h2 className="section-title" style={{ marginTop: 10 }}>현재 학기 생성</h2>
        <p className="section-copy">학기 날짜는 시스템이 추측하지 않습니다. 실제 학사일정을 확인한 뒤 입력하세요.</p>

        <div className="form-grid" style={{ marginTop: 24 }}>
          <div className="field">
            <label htmlFor="core-term-code">학기 코드</label>
            <input id="core-term-code" className="input" required value={termCode} onChange={(event) => setTermCode(event.target.value)} data-testid="input-core-term-code" />
          </div>
          <div className="field">
            <label htmlFor="core-term-name">학기 이름</label>
            <input id="core-term-name" className="input" required value={termName} onChange={(event) => setTermName(event.target.value)} data-testid="input-core-term-name" />
          </div>
          <div className="field">
            <label htmlFor="core-term-start">시작일</label>
            <input id="core-term-start" className="input" type="date" required value={startsOn} onChange={(event) => setStartsOn(event.target.value)} data-testid="input-core-term-start" />
          </div>
          <div className="field">
            <label htmlFor="core-term-end">종료일</label>
            <input id="core-term-end" className="input" type="date" required value={endsOn} onChange={(event) => setEndsOn(event.target.value)} data-testid="input-core-term-end" />
          </div>
        </div>

        <div className="side-note" style={{ marginTop: 20 }}>
          실행 시 G1–8·G10–12는 현재 검증된 grade 기준으로 자동 배정합니다. <strong>G9 31명은 A/B를 추측하지 않고 미배정 상태로 남깁니다.</strong>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" disabled={initializeTerm.isPending || !startsOn || !endsOn} data-testid="button-initialize-core-term">
            {initializeTerm.isPending ? '초기화 중' : '현재 학기 초기화'}
          </button>
        </div>
      </form>

      <section className="card card-pad">
        <div className="eyebrow">현재 Readiness</div>
        <h2 className="section-title" style={{ marginTop: 10 }}>학생 Core는 준비됨</h2>
        <p className="subheading" style={{ marginTop: 12 }}>
          Canonical 학생 UUID는 이미 180명 모두 생성되어 있습니다. 다음 단계는 학기/반 enrollment입니다.
        </p>
        <div className="side-note" style={{ marginTop: 22 }}>
          이 화면은 학생 master를 새로 만드는 것이 아니라 기존 Core 학생에 학기별 소속을 붙이는 단계입니다.
        </div>
      </section>
    </div> : <>
      <div className="metric-grid" style={{ marginTop: 28 }}>
        <div className="card metric-card"><div className="metric-label">현재 학기</div><div className="metric-value" style={{ fontSize: 17 }}>{current.termCode}</div><div className="muted" style={{ fontSize: 10 }}>{dateLabel(current.startsOn)} — {dateLabel(current.endsOn)}</div></div>
        <div className="card metric-card"><div className="metric-label">반</div><div className="metric-value">{current.classCount}</div></div>
        <div className="card metric-card"><div className="metric-label">Enrollment</div><div className="metric-value">{current.enrollmentCount}</div></div>
        <div className="card metric-card"><div className="metric-label">G9 배정</div><div className="metric-value">{current.grade9Assigned}/{current.grade9Total}</div></div>
        <div className="card metric-card"><div className="metric-label">G9 미배정</div><div className={current.grade9Pending > 0 ? 'metric-value danger-text' : 'metric-value success-text'}>{current.grade9Pending}</div></div>
      </div>

      <div className="card card-pad" style={{ marginTop: 26 }}>
        <div className="section-row" style={{ marginTop: 0 }}>
          <div>
            <div className="eyebrow">Phase 2</div>
            <h2 className="section-title" style={{ marginTop: 8 }}>G9-A / G9-B 확인 배정</h2>
            <p className="section-copy">별도 검증된 G9 명단을 보면서 한 명씩 배정합니다. 현재 선택은 언제든 A↔B로 수정할 수 있습니다.</p>
          </div>
          <div className="search-box"><Search size={15} /><input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="G9 학생 검색" data-testid="input-core-grade9-search" /></div>
        </div>

        {grade9Rows.length === 0 ? <EmptyState title="G9 학생이 없습니다" copy="현재 학기 또는 학생 데이터를 확인하세요." /> :
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>학생</th><th>현재 배정</th><th>G9-A</th><th>G9-B</th></tr></thead>
              <tbody>{grade9Rows.map((row) => <tr key={row.coreStudentId} data-testid={'row-core-grade9-' + row.coreStudentId}>
                <td><strong>{row.studentName}</strong></td>
                <td>{row.homeroom ?? <span className="pill pill-warning">미배정</span>}</td>
                <td><button className={'btn ' + (row.section === 'A' ? 'btn-primary' : 'btn-outline')} disabled={assignGrade9.isPending} onClick={() => assign(row.coreStudentId, 'A', row.studentName)} data-testid={'button-core-grade9-a-' + row.coreStudentId}>{row.section === 'A' && <Check size={13} />} G9-A</button></td>
                <td><button className={'btn ' + (row.section === 'B' ? 'btn-primary' : 'btn-outline')} disabled={assignGrade9.isPending} onClick={() => assign(row.coreStudentId, 'B', row.studentName)} data-testid={'button-core-grade9-b-' + row.coreStudentId}>{row.section === 'B' && <Check size={13} />} G9-B</button></td>
              </tr>)}</tbody>
            </table>
          </div>}
      </div>

      <div className="card card-pad" style={{ marginTop: 26 }}>
        <div className="section-row" style={{ marginTop: 0 }}>
          <div>
            <div className="eyebrow">Integration backlog</div>
            <h2 className="section-title" style={{ marginTop: 8 }}>아직 Core 통합이 끝나지 않은 학생</h2>
            <p className="section-copy">이 목록은 실데이터를 추측하기 위한 것이 아니라, 어떤 연결정보가 아직 비어 있는지 확인하기 위한 readiness 목록입니다.</p>
          </div>
          <span className="pill pill-warning">{pendingRows.length}명 남음</span>
        </div>

        {pendingRows.length === 0 ? <EmptyState title="Core 통합 완료" copy="활성 학생의 학번·Auth·현재 학적 연결이 모두 완료되었습니다." /> :
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>학생</th><th>학년/반</th><th>학번</th><th>Core Auth</th><th>외부 Auth</th><th>현재 학적</th><th>상태</th></tr></thead>
              <tbody>{pendingRows.map((row) => <tr key={row.coreStudentId}>
                <td><strong>{row.name}</strong></td>
                <td>{row.homeroom ?? ('G' + row.grade)}</td>
                <td>{row.hasStudentNo ? <span className="pill pill-positive">연결</span> : <span className="pill pill-warning">미연결</span>}</td>
                <td>{row.hasAuthLink ? <span className="pill pill-positive">연결</span> : <span className="pill pill-neutral">없음</span>}</td>
                <td>{row.hasExternalAuthLink ? <span className="pill pill-positive">연결</span> : <span className="pill pill-neutral">없음</span>}</td>
                <td>{row.hasCurrentEnrollment ? <span className="pill pill-positive">배정</span> : <span className="pill pill-warning">미배정</span>}</td>
                <td><span className={'pill ' + (row.readinessStatus === 'PARTIAL' ? 'pill-warning' : 'pill-neutral')}>{row.readinessStatus}</span></td>
              </tr>)}</tbody>
            </table>
          </div>}
      </div>
    </>}
  </div>;
}

function AdminAccountsPage() {
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const accounts = useAdminAccounts();
  const computerAccount = useComputerAccount();
  const provision = useProvisionAdminAccount();
  const update = useUpdateAdminProfile();

  const [editing, setEditing] = useState<AdminAccount | null | undefined>(undefined);
  const [credential, setCredential] = useState<{ loginId: string; temporaryPassword: string } | null>(null);
  const [form, setForm] = useState<{
    loginId: string;
    displayName: string;
    role: Role | '';
    disciplineScope: DisciplineScope | null;
    isLead: boolean;
    isActive: boolean;
  }>({
    loginId: '',
    displayName: '',
    role: '',
    disciplineScope: null,
    isLead: false,
    isActive: true,
  });

  const scopeLabel = (scope: DisciplineScope | null) => ({
    ALL: '전체',
    ELEMENTARY: '초등 G1–6',
    MIDDLE: '중등 G7–8',
    HIGH: '고등 G9–12',
  }[scope ?? 'ALL'] ?? '—');

  const refresh = () => queryClient.invalidateQueries({ queryKey: getAdminAccountsQueryKey() });

  const openNew = (role: '' | 'COMPUTER' = '') => {
    setForm({
      loginId: '',
      displayName: '',
      role,
      disciplineScope: null,
      isLead: false,
      isActive: true,
    });
    setEditing(null);
  };

  const openEdit = (account: AdminAccount) => {
    setForm({
      loginId: account.loginId,
      displayName: account.displayName,
      role: account.role,
      disciplineScope: account.disciplineScope,
      isLead: account.isLead,
      isActive: account.isActive,
    });
    setEditing(account);
  };

  const computer = form.role === 'COMPUTER';
  const computerRoleRequired = !computer && form.isActive &&
    usesComputerIdentity(form.loginId, form.displayName);
  const validAccountDetails = !computerRoleRequired && (computer
    ? computerAccount.isSuccess && !computerAccount.data
    : Boolean(form.displayName.trim() && form.loginId.trim()));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.role || !validAccountDetails || provision.isPending || update.isPending) return;
    const normalizedRole = form.role;
    const normalizedScope = normalizedRole === 'SEONDO' ? form.disciplineScope : null;
    const normalizedLead = normalizedRole === 'SEONDO' ? form.isLead : false;

    if (editing) {
      update.mutate({
        adminId: editing.id,
        displayName: form.displayName.trim(),
        role: normalizedRole,
        disciplineScope: normalizedScope,
        isLead: normalizedLead,
        isActive: form.isActive,
      }, {
        onSuccess: () => {
          refresh();
          setEditing(undefined);
          notify('관리자 계정 설정을 저장했습니다.');
        },
        onError: (error) => notify(errText(error), 'error'),
      });
      return;
    }

    provision.mutate({
      loginId: computer ? computerLoginId : form.loginId.trim().toLowerCase(),
      displayName: computer ? '컴감' : form.displayName.trim(),
      role: normalizedRole,
      disciplineScope: normalizedScope,
      isLead: normalizedLead,
    }, {
      onSuccess: (result) => {
        refresh();
        setEditing(undefined);
        setCredential({
          loginId: result.loginId,
          temporaryPassword: result.temporaryPassword,
        });
        if (computer) void computerAccount.refetch();
        notify(computer ? '컴감 공용 계정을 생성했습니다.' : '개인 관리자 계정을 생성했습니다.');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  if (accounts.isLoading) return <LoadingState />;
  if (accounts.isError) return <ErrorState error={accounts.error} retry={() => accounts.refetch()} />;

  const rows = accounts.data ?? [];

  return <div>
    <PageHeader
      eyebrow="Individual accountability"
      title="관리자 계정"
      copy="공유 역할 계정에서 개인 계정으로 단계적으로 전환합니다. 새 계정은 임시 비밀번호로 생성되며 첫 로그인 시 비밀번호 변경이 강제됩니다."
      action={<button className="btn btn-primary" onClick={() => openNew()} data-testid="button-new-admin-account"><Plus size={15} /> 계정 생성</button>}
    />

    <ComputerAccount account={computerAccount} onCreate={() => openNew('COMPUTER')} />

    <div className="side-note" style={{ marginTop: 24 }}>
      <strong>전환 원칙</strong>
      <span style={{ marginLeft: 10 }}>공유계정은 당장 삭제하지 않습니다.</span>
      <div style={{ marginTop: 5 }}>
        개인계정 사용이 안정화된 뒤 shared SEONDO/SASAENG 계정을 비활성화합니다. 신규 기록은 인증된 개인 Auth UUID로 감사로그에 남습니다.
      </div>
    </div>

    <div className="card card-pad" style={{ marginTop: 24 }}>
      <div className="section-row" style={{ marginTop: 0 }}>
        <div>
          <h2 className="section-title">현재 관리자 계정</h2>
          <p className="section-copy">로그인 ID와 업무범위만 표시합니다. Auth UUID와 비밀번호는 노출하지 않습니다.</p>
        </div>
        <span className="pill pill-positive">{rows.filter((row) => row.isActive).length}개 활성</span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>이름</th><th>로그인 ID</th><th>역할</th><th>담당</th><th>권한</th><th>비밀번호</th><th>상태</th><th>관리</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id} data-testid={'row-admin-' + row.id}>
            <td><strong>{row.displayName}</strong>{row.isSelf ? <span className="muted"> · 나</span> : null}</td>
            <td><code>{row.loginId}</code></td>
            <td>{row.role === 'SEONDO' ? '선도부' : '사생회'}</td>
            <td>{row.role === 'SEONDO' ? scopeLabel(row.disciplineScope) : '기숙사'}</td>
            <td>{row.isLead ? <span className="pill pill-positive">선도부장</span> : <span className="pill pill-neutral">일반</span>}</td>
            <td>{row.mustChangePassword ? <span className="pill pill-warning">첫 변경 필요</span> : <span className="pill pill-positive">설정됨</span>}</td>
            <td><span className={'pill ' + (row.isActive ? 'pill-positive' : 'pill-neutral')}>{row.isActive ? '활성' : '비활성'}</span></td>
            <td><button className="btn btn-outline" onClick={() => openEdit(row)}>설정</button></td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>

    {editing !== undefined && <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-header">
          <div>
            <div className="eyebrow">{editing ? 'Account settings' : 'Provision account'}</div>
            <h2 className="modal-title">{editing ? '관리자 계정 설정' : '관리자 계정 생성'}</h2>
          </div>
          <button type="button" className="btn btn-icon btn-outline" onClick={() => setEditing(undefined)} aria-label="닫기"><X size={16} /></button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="admin-role">역할</label>
            <select
              id="admin-role"
              className="select"
              required
              value={form.role}
              onChange={(event) => {
                const role = event.target.value as Role;
                setForm({
                  ...form,
                  role,
                  disciplineScope: role === 'SEONDO' ? (form.disciplineScope ?? 'MIDDLE') : null,
                  isLead: role === 'SEONDO' ? form.isLead : false,
                });
              }}
            >
              {!editing && <option value="" disabled>역할 선택</option>}
              {!editing && <option value="COMPUTER" disabled={!computerAccount.isSuccess || Boolean(computerAccount.data)}>컴감 (공용)</option>}
              <option value="SEONDO">선도부</option>
              <option value="SASAENG">사생회</option>
            </select>
          </div>

          <div className="field full">
            <label htmlFor="admin-display-name">표시 이름</label>
            <input id="admin-display-name" className="input" required readOnly={computer} maxLength={80} value={computer ? '컴감' : form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
          </div>

          <div className="field full">
            <label htmlFor="admin-login-id">로그인 ID</label>
            <input
              id="admin-login-id"
              className="input"
              required
              disabled={Boolean(editing) || computer}
              maxLength={32}
              value={computer ? computerLoginId : form.loginId}
              onChange={(event) => setForm({ ...form, loginId: event.target.value.toLowerCase() })}
              placeholder="영문 소문자/숫자/._-"
            />
            {!editing && !computer && <span className="muted" style={{ fontSize: 11 }}>실제 Auth 이메일은 내부적으로 ID@scale.dics.kr 형식으로 생성됩니다.</span>}
          </div>

          {computer && <p className="field full">중·고등학생의 컴퓨터 규정 벌점만 입력할 수 있습니다.</p>}
          {computerRoleRequired && <p className="field full danger-text" role="alert">
            {editing ? '컴감 전용 이름 또는 ID입니다. 이 관리자 계정을 비활성화한 뒤 컴감 공용 계정을 사용해주세요.' :
              '컴감 전용 이름 또는 ID입니다. 역할에서 ‘컴감 (공용)’을 선택하세요.'}
          </p>}

          {form.role === 'SEONDO' && <div className="field">
            <label htmlFor="admin-scope">담당 범위</label>
            <select id="admin-scope" className="select" disabled={form.isLead} value={form.disciplineScope ?? 'MIDDLE'} onChange={(event) => setForm({ ...form, disciplineScope: event.target.value as DisciplineScope })}>
              <option value="ELEMENTARY">초등 G1–6</option>
              <option value="MIDDLE">중등 G7–8</option>
              <option value="HIGH">고등 G9–12</option>
              <option value="ALL">전체</option>
            </select>
          </div>}

          {form.role === 'SEONDO' && <label className="check-row field full">
            <input type="checkbox" checked={form.isLead} onChange={(event) => setForm({ ...form, isLead: event.target.checked, disciplineScope: event.target.checked ? 'ALL' : (form.disciplineScope === 'ALL' ? 'MIDDLE' : form.disciplineScope) })} />
            선도부장 권한 — 정산·Core 설정·계정관리 접근
          </label>}

          {editing && <label className="check-row field full">
            <input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} />
            계정 활성화
          </label>}
        </div>

        <div className="side-note" style={{ marginTop: 18 }}>
          {editing
            ? '계정을 비활성화해도 과거 작성자/감사로그는 그대로 보존됩니다.'
            : '임시 비밀번호는 생성 직후 한 번만 화면에 표시합니다. 실제 사용자에게 별도 전달한 뒤 이 화면을 닫으세요.'}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => setEditing(undefined)}>취소</button>
          <button className="btn btn-primary" disabled={!form.role || !validAccountDetails || provision.isPending || update.isPending}>
            {editing ? '설정 저장' : (provision.isPending ? '계정 생성 중' : computer ? '컴감 공용 계정 생성' : '계정 생성')}
          </button>
        </div>
      </form>
    </div>}

    {credential && <div className="modal-backdrop">
      <div className="modal">
        <div className="modal-header">
          <div>
            <div className="eyebrow">One-time credential</div>
            <h2 className="modal-title">임시 로그인 정보</h2>
          </div>
        </div>

        <div className="side-note">
          <strong>이 비밀번호는 지금 한 번만 표시됩니다.</strong>
          <div style={{ marginTop: 6 }}>사용자는 첫 로그인 직후 새 비밀번호를 설정해야 합니다.</div>
        </div>

        <div className="form-grid" style={{ marginTop: 20 }}>
          <div className="field full">
            <label>로그인 ID</label>
            <div className="credential-box"><code>{credential.loginId}</code></div>
          </div>
          <div className="field full">
            <label>임시 비밀번호</label>
            <div className="credential-box"><code>{credential.temporaryPassword}</code></div>
          </div>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-outline"
            onClick={async () => {
              await navigator.clipboard.writeText('ID: ' + credential.loginId + '\nTemporary password: ' + credential.temporaryPassword);
              notify('임시 로그인 정보를 클립보드에 복사했습니다.');
            }}
          >복사</button>
          <button type="button" className="btn btn-primary" onClick={() => setCredential(null)}>확인 후 닫기</button>
        </div>
      </div>
    </div>}
  </div>;
}

function AuditLogPage() {
  const logs = useDisciplineAuditLogs();
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'INSERT' | 'UPDATE' | 'DELETE'>('ALL');

  if (logs.isLoading) return <LoadingState />;
  if (logs.isError) return <ErrorState error={logs.error} retry={() => logs.refetch()} />;

  const entityTypes = Array.from(new Set((logs.data ?? []).map((log) => log.entityType))).sort();
  const rows = (logs.data ?? []).filter((log) =>
    (entityFilter === 'ALL' || log.entityType === entityFilter)
    && (actionFilter === 'ALL' || log.action === actionFilter)
  );

  const actionLabel = (action: 'INSERT' | 'UPDATE' | 'DELETE') =>
    action === 'INSERT' ? '생성' : action === 'UPDATE' ? '수정' : '삭제';

  const entityLabel = (entity: string) => ({
    point_records: '점수 기록',
    reflection_records: '반성문',
    punishments: '처분',
    settlement_periods: '정산기간',
  }[entity] ?? entity);

  const pretty = (value: Record<string, unknown> | null) =>
    value ? JSON.stringify(value, null, 2) : '—';

  return <div>
    <PageHeader
      eyebrow="책임성 · 추적"
      title="감사 로그"
      copy="생활지도 기록의 생성·수정·삭제 이력을 인증된 관리자 계정 기준으로 확인합니다."
    />

    <div className="card card-pad" style={{ marginTop: 28 }}>
      <div className="filter-bar">
        <div className="field">
          <label htmlFor="audit-entity">기록 종류</label>
          <select id="audit-entity" className="select" value={entityFilter} onChange={(event) => setEntityFilter(event.target.value)} data-testid="select-audit-entity">
            <option value="ALL">전체</option>
            {entityTypes.map((entity) => <option key={entity} value={entity}>{entityLabel(entity)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="audit-action">변경 종류</label>
          <select id="audit-action" className="select" value={actionFilter} onChange={(event) => setActionFilter(event.target.value as 'ALL' | 'INSERT' | 'UPDATE' | 'DELETE')} data-testid="select-audit-action">
            <option value="ALL">전체</option>
            <option value="INSERT">생성</option>
            <option value="UPDATE">수정</option>
            <option value="DELETE">삭제</option>
          </select>
        </div>
      </div>

      {rows.length === 0 ? <EmptyState title="감사 기록이 없습니다" copy="Audit 적용 이후 변경이 발생하면 여기에 기록됩니다." /> :
        <div className="activity-list" style={{ marginTop: 20 }}>
          {rows.map((log) => <div className="activity-row" key={log.id} style={{ alignItems: 'flex-start' }} data-testid={'row-audit-' + log.id}>
            <div className="activity-mark"><Database size={15} /></div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="activity-label">
                {log.actorName} · {entityLabel(log.entityType)} #{log.entityId ?? '—'} · {actionLabel(log.action)}
              </div>
              <div className="record-meta">{dateTimeLabel(log.createdAt)}{log.actorRole ? ' · ' + (log.actorRole === 'SEONDO' ? '선도부' : '사생회') : ''}</div>
              <details style={{ marginTop: 8 }}>
                <summary className="table-link" style={{ cursor: 'pointer' }}>변경 상세 보기</summary>
                <div className="detail-grid" style={{ marginTop: 10 }}>
                  <div>
                    <div className="eyebrow">BEFORE</div>
                    <pre className="audit-json">{pretty(log.beforeData)}</pre>
                  </div>
                  <div>
                    <div className="eyebrow">AFTER</div>
                    <pre className="audit-json">{pretty(log.afterData)}</pre>
                  </div>
                </div>
              </details>
            </div>
          </div>)}
        </div>}
    </div>
  </div>;
}

function PunishmentsPage() {
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const { admin } = useAuth();
  const students = useDisciplineRoster();
  const punishments = useListPunishments();
  const create = useCreatePunishment();
  const setViolation = useSetPunishmentViolation();
  const [studentId, setStudentId] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const toggleType = (value: string) => setTypes((current) => current.includes(value) ? current.filter((item) => item !== value) : current.length < 2 ? [...current, value] : current);
  const selectedStudent = (students.data ?? []).find((student) => String(student.id) === studentId);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!admin || !selectedStudent?.coreStudentId) {
      if (studentId) notify('이 학생의 Core Identity 연결을 확인해주세요.', 'error');
      return;
    }
    create.mutate({
      data: {
        coreStudentId: selectedStudent.coreStudentId,
        types,
        startDate,
        endDate,
        enteredByName: admin.displayName,
      },
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListPunishmentsQueryKey() });
        setStudentId('');
        setTypes([]);
        notify('처분이 등록되었습니다.');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };
  if (students.isLoading || punishments.isLoading) return <LoadingState />;
  if (students.isError || punishments.isError) return <ErrorState error={students.error ?? punishments.error} retry={() => { students.refetch(); punishments.refetch(); }} />;
  return <div><PageHeader eyebrow="사생회 운영" title="기숙사 처분" copy="수동 처분과 위반 여부를 같은 화면에서 기록합니다." /><div className="detail-grid" style={{ marginTop: 30 }}><form className="card card-pad" onSubmit={submit}><h2 className="section-title">처분 등록</h2><p className="section-copy">한 번에 최대 두 가지 처분을 선택할 수 있습니다.</p><div className="form-grid" style={{ marginTop: 24 }}><div className="field full"><label htmlFor="punishment-student">학생</label><select id="punishment-student" className="select" required value={studentId} onChange={(event) => setStudentId(event.target.value)} data-testid="select-punishment-student"><option value="">학생 선택</option>{(students.data ?? []).map((student) => <option key={student.id} value={student.id}>{student.name} · {student.grade}학년</option>)}</select></div><div className="field full"><label>처분 유형 <span className="muted">({types.length}/2)</span></label><div className="filter-bar">{PUNISHMENT_TYPES.map((value) => <button type="button" key={value} className={`btn ${types.includes(value) ? 'btn-primary' : 'btn-outline'}`} onClick={() => toggleType(value)} data-testid={`button-punishment-type-${value}`}>{types.includes(value) && <Check size={13} />}{value}</button>)}</div></div><div className="field"><label htmlFor="punishment-start">시작일</label><input id="punishment-start" className="input" type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} data-testid="input-punishment-start" /></div><div className="field"><label htmlFor="punishment-end">종료일</label><input id="punishment-end" className="input" type="date" required value={endDate} onChange={(event) => setEndDate(event.target.value)} data-testid="input-punishment-end" /></div><div className="side-note field full">기록자 <strong>{admin?.displayName ?? '로그인 관리자'}</strong> · 인증된 계정으로 자동 기록됩니다.</div></div><div className="modal-actions"><button className="btn btn-primary" disabled={create.isPending || !studentId || !selectedStudent?.coreStudentId || types.length === 0} data-testid="button-submit-punishment">{create.isPending ? '저장 중' : '처분 등록'}</button></div></form><section className="card card-pad"><div className="section-row" style={{ margin: 0 }}><div><h2 className="section-title">최근 처분</h2><p className="section-copy">위반 시 규정에 따라 상태를 갱신합니다.</p></div></div>{punishments.data?.length === 0 ? <EmptyState title="처분 기록이 없습니다" copy="등록된 기숙사 처분이 없습니다." /> : <div className="activity-list">{punishments.data?.map((punishment) => <div className="activity-row" key={punishment.id} data-testid={`row-manual-punishment-${punishment.id}`}><div className="activity-mark"><BedDouble size={15} /></div><div style={{ minWidth: 0 }}><div className="activity-label">{punishment.studentName} · {punishment.types.join(' · ')}</div><div className="record-meta">{dateLabel(punishment.startDate)} — {dateLabel(punishment.endDate)} · {punishment.enteredByName}</div></div><button className={`pill ${punishment.violated ? 'pill-negative' : 'pill-neutral'}`} onClick={() => setViolation.mutate({ id: punishment.id, violated: !punishment.violated }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPunishmentsQueryKey() }), onError: (error) => notify(errText(error), 'error') })} data-testid={`button-punishment-violation-${punishment.id}`}>{punishment.violated ? '위반 기록됨' : '위반 없음'}</button></div>)}</div>}</section></div></div>;
}

function DepartmentMeritAdminPage() {
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const departments = useDepartmentMeritAdmin();
  const members = useDepartmentCurrentMembers();
  const weeklyStatus = useDepartmentMeritStatus();
  const ensureWeeklyMerits = useEnsureWeeklyDepartmentMerits();
  const students = useCoreStudentReadiness();
  const saveRule = useCreateDepartmentWithMeritRule();
  const setMembership = useSetDepartmentStudentMembership();
  const setDepartmentActive = useSetDepartmentActive();

  // null: initial selection pending; empty string: user is creating a department.
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentId, setStudentId] = useState('');
  const [membershipDate, setMembershipDate] = useState(currentWeekMonday());
  const [form, setForm] = useState({
    code: '',
    name: '',
    points: '1',
    itemLabel: '부서활동 주간 상점',
    effectiveFrom: currentWeekMonday(),
  });

  const departmentRows = departments.data ?? [];
  const selectedDepartment = departmentRows.find((row) => row.departmentId === selectedDepartmentId) ?? null;

  useEffect(() => {
    if (selectedDepartmentId === null && departmentRows.length > 0) {
      setSelectedDepartmentId(departmentRows[0].departmentId);
    }
  }, [departmentRows, selectedDepartmentId]);

  useEffect(() => {
    if (!selectedDepartment) return;
    setForm({
      code: selectedDepartment.code,
      name: selectedDepartment.name,
      points: String(selectedDepartment.points ?? 1),
      itemLabel: selectedDepartment.itemLabel ?? '부서활동 주간 상점',
      effectiveFrom: selectedDepartment.effectiveFrom ?? currentWeekMonday(),
    });
  }, [selectedDepartment?.departmentId]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getDepartmentMeritAdminQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDepartmentMembersQueryKey() });
    queryClient.invalidateQueries({ queryKey: getDepartmentMeritStatusQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
    queryClient.invalidateQueries({ queryKey: ['discipline-history'] });
    queryClient.invalidateQueries({ queryKey: ['point-record-archive'] });
  };

  const currentMembers = (members.data ?? []).filter((row) => row.departmentId === selectedDepartmentId);
  const memberIds = new Set(currentMembers.map((row) => row.coreStudentId));
  const needle = studentSearch.trim().toLowerCase();
  const candidates = (students.data ?? []).filter((row) =>
    !memberIds.has(row.coreStudentId)
    && (
      !needle
      || row.name.toLowerCase().includes(needle)
      || (row.studentNo ?? '').toLowerCase().includes(needle)
      || (row.homeroom ?? '').toLowerCase().includes(needle)
    )
  ).slice(0, 50);

  const resetNewDepartment = () => {
    setSelectedDepartmentId('');
    setForm({
      code: '',
      name: '',
      points: '1',
      itemLabel: '부서활동 주간 상점',
      effectiveFrom: currentWeekMonday(),
    });
  };

  const submitDepartment = (event: FormEvent) => {
    event.preventDefault();
    const points = Number(form.points);
    if (!form.code.trim() || !form.name.trim() || !form.itemLabel.trim() || !Number.isFinite(points)) return;

    saveRule.mutate({
      code: form.code.trim(),
      name: form.name.trim(),
      points,
      itemLabel: form.itemLabel.trim(),
      effectiveFrom: form.effectiveFrom,
    }, {
      onSuccess: (departmentId) => {
        refresh();
        setSelectedDepartmentId(departmentId);
        notify('부서와 주간 상점 규칙을 저장했습니다.');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  const addMember = () => {
    if (!selectedDepartmentId || !studentId) return;
    setMembership.mutate({
      departmentId: selectedDepartmentId,
      studentId,
      active: true,
      effectiveOn: membershipDate,
    }, {
      onSuccess: () => {
        refresh();
        setStudentId('');
        setStudentSearch('');
        notify('부서 소속 학생을 추가했습니다.');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  const removeMember = (coreStudentId: string) => {
    if (!selectedDepartmentId) return;
    if (!window.confirm('오늘부터 이 학생을 현재 부서 명단에서 제외할까요? 이미 반영된 상점 기록은 유지됩니다.')) return;

    setMembership.mutate({
      departmentId: selectedDepartmentId,
      studentId: coreStudentId,
      active: false,
      effectiveOn: today(),
    }, {
      onSuccess: () => {
        refresh();
        notify('부서 소속을 종료했습니다.');
      },
      onError: (error) => notify(errText(error), 'error'),
    });
  };

  if (departments.isLoading || members.isLoading || weeklyStatus.isLoading || students.isLoading) return <LoadingState />;
  if (departments.isError || members.isError || weeklyStatus.isError || students.isError) {
    return <ErrorState
      error={departments.error ?? members.error ?? weeklyStatus.error ?? students.error}
      retry={() => { departments.refetch(); members.refetch(); weeklyStatus.refetch(); students.refetch(); }}
    />;
  }

  const expectedThisWeek = weeklyStatus.data?.length ?? 0;
  const generatedThisWeek = weeklyStatus.data?.filter((row) => row.generated).length ?? 0;

  return <div>
    <PageHeader
      eyebrow="주간 자동 상점"
      title="부서상점 자동반영"
      copy="부서 소속과 주간 상점 규칙을 관리합니다. 매주 월요일 00:00(한국 시간) 자동 반영하고, 선도부 접속 시 누락 건을 다시 확인합니다."
      action={<button className="btn btn-primary" onClick={resetNewDepartment} data-testid="button-new-department"><Plus size={15} /> 새 부서</button>}
    />

    <div className="side-note" style={{ marginTop: 24 }}>
      <strong>이번 주 자동 상점</strong>
      <span style={{ marginLeft: 10 }}>{generatedThisWeek}/{expectedThisWeek}건 생성됨</span>
      <button
        type="button"
        className="btn btn-outline"
        style={{ marginLeft: 12 }}
        disabled={ensureWeeklyMerits.isPending}
        onClick={() => ensureWeeklyMerits.mutate(undefined, {
          onSuccess: (inserted) => {
            refresh();
            notify(inserted > 0 ? '이번 주 부서활동 상점 ' + inserted + '건을 반영했습니다.' : '이번 주 부서활동 상점은 이미 최신 상태입니다.');
          },
          onError: (error) => notify(errText(error), 'error'),
        })}
        data-testid="button-ensure-department-merits"
      >
        <RefreshCw size={14} /> 이번 주 반영
      </button>
    </div>

    <div className="detail-grid" style={{ marginTop: 22 }}>
      <section className="card card-pad">
        <div className="section-row" style={{ marginTop: 0 }}>
          <div>
            <div className="eyebrow">Departments</div>
            <h2 className="section-title" style={{ marginTop: 8 }}>부서 목록</h2>
          </div>
          <span className="pill pill-positive">{departmentRows.filter((row) => row.isActive).length}개 활성</span>
        </div>

        {departmentRows.length === 0 ? <EmptyState title="등록된 부서가 없습니다" copy="새 부서를 만들고 주간 상점 규칙을 지정하세요." /> :
          <div className="activity-list">
            {departmentRows.map((row) => <button
              type="button"
              key={row.departmentId}
              className={'activity-row department-row-button ' + (selectedDepartmentId === row.departmentId ? 'selected' : '')}
              onClick={() => setSelectedDepartmentId(row.departmentId)}
              data-testid={'button-department-' + row.departmentId}
            >
              <div className="activity-mark"><ArrowUpRight size={15} /></div>
              <div style={{ textAlign: 'left', minWidth: 0, flex: 1 }}>
                <div className="activity-label">{row.name}</div>
                <div className="record-meta">
                  {row.code} · {row.points != null ? '+' + row.points + '점/주' : '규칙 없음'} · 현재 {row.currentMemberCount}명
                </div>
              </div>
              <span className={'pill ' + (row.isActive ? 'pill-positive' : 'pill-neutral')}>{row.isActive ? '활성' : '중지'}</span>
            </button>)}
          </div>}
      </section>

      <form className="card card-pad" onSubmit={submitDepartment}>
        <div className="eyebrow">{selectedDepartment ? 'Rule version' : 'New department'}</div>
        <h2 className="section-title" style={{ marginTop: 8 }}>{selectedDepartment ? '부서 / 상점 규칙 수정' : '새 부서 만들기'}</h2>
        <p className="section-copy">점수를 변경하면 이전 규칙은 이력으로 남고 새 effective date부터 새 규칙이 적용됩니다.</p>

        <div className="form-grid" style={{ marginTop: 22 }}>
          <div className="field">
            <label htmlFor="dept-code">부서 코드</label>
            <input id="dept-code" className="input" required maxLength={40} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="예: MEDIA" />
          </div>
          <div className="field">
            <label htmlFor="dept-name">부서명</label>
            <input id="dept-name" className="input" required maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="dept-points">주간 상점</label>
            <input id="dept-points" className="input" type="number" min="1" max="20" required value={form.points} onChange={(event) => setForm({ ...form, points: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="dept-effective">적용 시작일</label>
            <input id="dept-effective" className="input" type="date" required value={form.effectiveFrom} onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })} />
          </div>
          <div className="field full">
            <label htmlFor="dept-item-label">상점 기록명</label>
            <input id="dept-item-label" className="input" required maxLength={120} value={form.itemLabel} onChange={(event) => setForm({ ...form, itemLabel: event.target.value })} />
          </div>
        </div>

        <div className="modal-actions">
          {selectedDepartment && <button
            type="button"
            className="btn btn-outline"
            disabled={setDepartmentActive.isPending}
            onClick={() => setDepartmentActive.mutate({
              departmentId: selectedDepartment.departmentId,
              active: !selectedDepartment.isActive,
            }, {
              onSuccess: () => {
                refresh();
                notify(selectedDepartment.isActive ? '부서를 중지했습니다.' : '부서를 다시 활성화했습니다.');
              },
              onError: (error) => notify(errText(error), 'error'),
            })}
          >{selectedDepartment.isActive ? '부서 중지' : '부서 활성화'}</button>}
          <button className="btn btn-primary" disabled={saveRule.isPending}>규칙 저장</button>
        </div>
      </form>
    </div>

    <section className="card card-pad" style={{ marginTop: 26 }}>
      <div className="section-row" style={{ marginTop: 0 }}>
        <div>
          <div className="eyebrow">Membership</div>
          <h2 className="section-title" style={{ marginTop: 8 }}>{selectedDepartment ? selectedDepartment.name + ' 소속 학생' : '부서를 먼저 선택하세요'}</h2>
          <p className="section-copy">종료일부터 현재 명단에서 제외됩니다. 시작일·종료일과 기존 상점 기록은 보존됩니다.</p>
        </div>
        {selectedDepartment && <span className="pill pill-positive">{currentMembers.length}명</span>}
      </div>

      {selectedDepartment ? <>
        <div className="form-grid" style={{ marginTop: 20 }}>
          <div className="field full">
            <label htmlFor="dept-student-search">학생 검색</label>
            <div className="search-box"><Search size={15} /><input
              id="dept-student-search"
              className="input"
              value={studentSearch}
              onChange={(event) => { setStudentSearch(event.target.value); setStudentId(''); }}
              placeholder="이름 · 학번 · 반"
            /></div>
            <select className="select" value={studentId} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">추가할 학생 선택</option>
              {candidates.map((row) => <option key={row.coreStudentId} value={row.coreStudentId}>
                {row.name + ' · ' + (row.homeroom ?? ('G' + row.grade)) + (row.studentNo ? ' · ' + row.studentNo : '')}
              </option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="membership-date">소속 시작일</label>
            <input id="membership-date" className="input" type="date" value={membershipDate} onChange={(event) => setMembershipDate(event.target.value)} />
          </div>
          <div className="field" style={{ justifyContent: 'end' }}>
            <label>&nbsp;</label>
            <button type="button" className="btn btn-primary" disabled={!studentId || setMembership.isPending} onClick={addMember}>
              <Plus size={14} /> 학생 추가
            </button>
          </div>
        </div>

        <div className="side-note" style={{ marginTop: 16 }}>
          이번 주 월요일({dateLabel(currentWeekMonday())}) 이전/당일부터 유효한 소속만 이번 주 자동 상점 대상이 됩니다. 이미 생성된 과거 상점은 소속 종료 시 삭제하지 않습니다.
        </div>

        {currentMembers.length === 0 ? <EmptyState title="현재 소속 학생이 없습니다" copy="학생을 추가하면 주간 자동 상점 대상에 포함됩니다." /> :
          <div className="table-wrap" style={{ marginTop: 18 }}>
            <table className="data-table">
              <thead><tr><th>학생</th><th>학년/반</th><th>학번</th><th>시작일</th><th>관리</th></tr></thead>
              <tbody>{currentMembers.map((row) => <tr key={row.membershipId}>
                <td><strong>{row.studentName}</strong></td>
                <td>{row.homeroom ?? (row.grade ? 'G' + row.grade : '—')}</td>
                <td className="muted">{row.studentNo ?? '미발급'}</td>
                <td>{dateLabel(row.startsOn)}</td>
                <td><button type="button" className="btn btn-outline" disabled={setMembership.isPending} onClick={() => removeMember(row.coreStudentId)}>소속 종료</button></td>
              </tr>)}</tbody>
            </table>
          </div>}
      </> : <EmptyState title="부서 선택 필요" copy="왼쪽에서 부서를 선택하거나 새 부서를 만드세요." />}
    </section>
  </div>;
}

function PointItemsPage({ type }: { type: 'NEGATIVE' | 'POSITIVE' }) {
  const queryClient = useQueryClient();
  const notify = useContext(NoticeContext);
  const items = useListPointItems({ type, includeInactive: true });
  const create = useCreatePointItem();
  const update = useUpdatePointItem();
  const remove = useDeletePointItem();
  const importer = useImportPointItems();
  const [editing, setEditing] = useState<PointItem | null | undefined>(undefined);
  const [importText, setImportText] = useState('');
  const [sheetItems, setSheetItems] = useState<Array<{ name: string; fixedPoints: number | null }> | null>(null);
  const [readingImport, setReadingImport] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [form, setForm] = useState({ name: '', type, fixedPoints: '', isFixed: false, isActive: true });
  const list = useMemo(() => sheetItems ?? importText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => { const [name, score] = line.split(',').map((cell) => cell.trim()); return { name, fixedPoints: score ? Number(score) : null }; }), [importText, sheetItems]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListPointItemsQueryKey({ type, includeInactive: true }) });
  const openNew = () => { setForm({ name: '', type, fixedPoints: '', isFixed: false, isActive: true }); setEditing(null); };
  const openEdit = (item: PointItem) => { setForm({ name: item.name, type: item.type, fixedPoints: item.fixedPoints == null ? '' : String(item.fixedPoints), isFixed: item.isFixed, isActive: item.isActive }); setEditing(item); };
  const save = (event: FormEvent) => { event.preventDefault(); const data = { name: form.name.trim(), type, fixedPoints: form.fixedPoints ? Number(form.fixedPoints) : null, isFixed: form.isFixed, isActive: form.isActive }; const done = { onSuccess: () => { refresh(); setEditing(undefined); }, onError: (error: unknown) => notify(errText(error), 'error') }; if (editing) update.mutate({ id: editing.id, data }, done); else create.mutate({ data }, done); };
  const importItems = () => { importer.mutate({ data: { items: list, sourceSheet: sheetItems !== null } }, { onSuccess: () => { refresh(); setShowImport(false); setImportText(''); setSheetItems(null); }, onError: (error) => notify(errText(error), 'error') }); };
  const importIsValid = list.length > 0
    && new Set(list.map((item) => item.name)).size === list.length
    && list.every((item) => item.name && item.name.length <= 80
      && (item.fixedPoints == null || (Number.isInteger(item.fixedPoints) && item.fixedPoints >= 1 && item.fixedPoints <= 100)));
  const readPointItems = async (file?: File) => {
    if (!file) return;
    setReadingImport(true);
    setSheetItems(null);
    setImportText('');
    try {
      if (!file.name.toLowerCase().endsWith('.xlsx')) {
        setImportText(await file.text());
        return;
      }
      if (file.size > 10 * 1024 * 1024) throw new Error('10MB 이하의 엑셀 파일을 선택해주세요.');
      const { default: readExcel } = await import('read-excel-file/browser');
      const sheet = (await readExcel(file)).find((entry) => entry.sheet === '벌점 항목 관리');
      const header = sheet?.data.findIndex((row) => row[1] === '벌점 항목' && row[2] === '점수') ?? -1;
      if (!sheet || header < 0) throw new Error('벌점 항목 관리 탭의 B열(벌점 항목)과 C열(점수)을 확인해주세요.');
      setSheetItems(sheet.data.slice(header + 1).flatMap((row) => {
        const name = typeof row[1] === 'string' ? row[1].trim() : '';
        if (!name && row[2] == null) return [];
        return [{ name, fixedPoints: row[2] == null ? null : typeof row[2] === 'number' ? Math.abs(row[2]) : NaN }];
      }));
    } catch (error) {
      notify(errText(error), 'error');
    } finally {
      setReadingImport(false);
    }
  };
  if (items.isLoading) return <LoadingState />;
  if (items.isError) return <ErrorState error={items.error} retry={() => items.refetch()} />;
  return <div><PageHeader eyebrow="기준 관리" title={type === 'NEGATIVE' ? '벌점항목관리' : '상점항목관리'} copy={(type === 'NEGATIVE' ? '벌점' : '상점') + ' 입력에 쓰이는 항목과 고정 점수를 관리합니다.'} action={<>{type === 'NEGATIVE' && <button className="btn btn-outline" onClick={() => setShowImport(true)} data-testid="button-open-import"><FileSpreadsheet size={15} /> 엑셀 가져오기</button>}<button className="btn btn-primary" onClick={openNew} data-testid="button-add-point-item"><Plus size={15} /> 항목 추가</button></>} /><div className="card card-pad" style={{ marginTop: 30 }}><div className="section-row" style={{ margin: 0 }}><div><h2 className="section-title">활성 및 비활성 항목</h2><p className="section-copy">비활성화된 항목은 입력 화면에서 선택되지 않습니다.</p></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>항목명</th><th>구분</th><th>고정 점수</th><th>상태</th><th>관리</th></tr></thead><tbody>{(items.data ?? []).map((item) => <tr key={item.id} data-testid={`row-point-item-${item.id}`}><td>{item.name}</td><td><span className={`pill ${item.type === 'NEGATIVE' ? 'pill-negative' : 'pill-positive'}`}>{item.type === 'NEGATIVE' ? '벌점' : '상점'}</span></td><td>{item.isFixed ? `${item.fixedPoints ?? 0}점` : '수기 입력'}</td><td><span className={`pill ${item.isActive ? 'pill-positive' : 'pill-neutral'}`}>{item.isActive ? '활성' : '비활성'}</span></td><td><div className="toolbar-right"><button className="btn btn-icon btn-outline" onClick={() => openEdit(item)} aria-label={`${item.name} 수정`} data-testid={`button-edit-point-item-${item.id}`}><Pencil size={14} /></button><button className="btn btn-icon btn-danger" onClick={() => { if (window.confirm(`${item.name} 항목을 비활성화할까요?`)) remove.mutate({ id: item.id }, { onSuccess: refresh, onError: (error) => notify(errText(error), 'error') }); }} aria-label={`${item.name} 삭제`} data-testid={`button-delete-point-item-${item.id}`}><Trash2 size={14} /></button></div></td></tr>)}</tbody></table></div>{items.data?.length === 0 && <EmptyState title="항목이 없습니다" copy="항목을 추가하면 기록 입력 화면에서 선택할 수 있습니다." />}</div>{editing !== undefined && <div className="modal-backdrop"><form className="modal" onSubmit={save}><div className="modal-header"><div><div className="eyebrow">기준 항목</div><h2 className="modal-title">{editing ? '항목 수정' : '새 항목'}</h2></div><button type="button" className="btn btn-icon btn-outline" onClick={() => setEditing(undefined)} aria-label="닫기" data-testid="button-close-point-item"><X size={16} /></button></div><div className="form-grid"><div className="field full"><label htmlFor="item-name">항목명</label><input id="item-name" className="input" required maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} data-testid="input-point-item-name" /></div><div className="field"><label>구분</label><span className={'pill ' + (type === 'NEGATIVE' ? 'pill-negative' : 'pill-positive')}>{type === 'NEGATIVE' ? '벌점' : '상점'}</span></div><div className="field"><label htmlFor="item-score">고정 점수</label><input id="item-score" className="input" type="number" min="0" max="100" value={form.fixedPoints} onChange={(event) => setForm({ ...form, fixedPoints: event.target.value })} placeholder="비워두면 수기 입력" data-testid="input-point-item-score" /></div><label className="check-row field full"><input type="checkbox" checked={form.isFixed} onChange={(event) => setForm({ ...form, isFixed: event.target.checked })} data-testid="checkbox-point-item-fixed" /> 고정 점수 항목으로 사용</label><label className="check-row field full"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} data-testid="checkbox-point-item-active" /> 입력 화면에 활성화</label></div><div className="modal-actions"><button type="button" className="btn btn-outline" onClick={() => setEditing(undefined)} data-testid="button-cancel-point-item">취소</button><button className="btn btn-primary" disabled={create.isPending || update.isPending} data-testid="button-submit-point-item">저장하기</button></div></form></div>}{showImport && <div className="modal-backdrop"><div className="modal modal-wide"><div className="modal-header"><div><div className="eyebrow">대량 등록</div><h2 className="modal-title">엑셀 미리보기</h2></div><button className="btn btn-icon btn-outline" onClick={() => setShowImport(false)} aria-label="닫기" data-testid="button-close-import"><X size={16} /></button></div><div className="csv-hint"><span>원본 엑셀의 ‘벌점 항목 관리’ 탭 또는 항목명·점수 두 열의 CSV를 선택하세요.</span><label className="btn btn-outline" htmlFor="csv-file"><FileSpreadsheet size={14} /> 파일 선택</label><input id="csv-file" type="file" accept=".xlsx,.csv,.txt" disabled={readingImport} style={{ display: 'none' }} onChange={(event) => { void readPointItems(event.target.files?.[0]); }} data-testid="input-import-file" /></div><textarea className="input" style={{ marginTop: 15, width: '100%', minHeight: 100, resize: 'vertical' }} placeholder={'생활 태도, 2\n기숙사 정리, 1'} value={importText} onChange={(event) => { setSheetItems(null); setImportText(event.target.value); }} data-testid="textarea-import-data" /><div className="import-preview" style={{ marginTop: 15 }}><table className="data-table"><thead><tr><th>항목명</th><th>고정 점수</th><th>검증</th></tr></thead><tbody>{list.map((item, index) => <tr key={`${item.name}-${index}`}><td>{item.name || '이름 없음'}</td><td>{Number.isFinite(item.fixedPoints) ? item.fixedPoints : '수기 입력'}</td><td>{item.name && (item.fixedPoints == null || (Number.isInteger(item.fixedPoints) && item.fixedPoints >= 1 && item.fixedPoints <= 100)) ? <span className="success-text">유효</span> : <span className="danger-text">확인 필요</span>}</td></tr>)}</tbody></table></div><div className="modal-actions"><button className="btn btn-outline" onClick={() => setShowImport(false)} data-testid="button-cancel-import">취소</button><button className="btn btn-primary" disabled={readingImport || importer.isPending || !importIsValid} onClick={importItems} data-testid="button-submit-import">{importer.isPending ? '가져오는 중' : `${list.length}개 ${sheetItems ? '원본 기준으로 반영' : '가져오기'}`}</button></div></div></div>}</div>;
}

function PublicHome() {
  // Internal operations tool: skip the former marketing-style landing page.
  return <LoginPage />;
}

function LoginPage() {
  const { session, loading } = useAuth();
  const { dark, toggle } = useTheme();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!loading && session) return <Redirect to="/dashboard" />;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!loginId.trim() || !password) return;
    setPending(true);
    setError(null);
    // Login IDs map to synthetic emails; accounts are provisioned by the maintainer.
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: `${loginId.trim()}@scale.dics.kr`,
      password,
    });
    if (signInError) {
      setError('아이디 또는 비밀번호를 확인해주세요.');
      setPending(false);
    }
    // On success the auth listener updates the session and the redirect above renders.
  };
  return <div className="landing" style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 20 }}><div className="login-theme"><ThemeToggle dark={dark} toggle={toggle} /></div><div className="login-panel"><div style={{ textAlign: 'center', marginBottom: 24 }}><Brand /><p className="subheading">관리자 계정으로 운영 콘솔에 들어갑니다.</p></div><form className="card card-pad" onSubmit={submit}><div className="eyebrow">관리자 로그인</div><h1 className="modal-title" style={{ marginTop: 8 }}>다니엘의 저울</h1><p className="section-copy" style={{ marginTop: 6 }}>승인된 운영 담당자만 로그인할 수 있습니다.</p><div className="form-grid" style={{ marginTop: 22 }}><div className="field full"><label htmlFor="login-id">아이디</label><input id="login-id" className="input" required autoComplete="username" value={loginId} onChange={(event) => setLoginId(event.target.value)} data-testid="input-login-id" /></div><div className="field full"><label htmlFor="login-password">비밀번호</label><input id="login-password" className="input" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} data-testid="input-login-password" /></div></div>{error && <p className="danger-text" style={{ fontSize: 12, marginTop: 14 }} role="alert" data-testid="text-login-error">{error}</p>}<div className="modal-actions"><button className="btn btn-primary" style={{ width: '100%' }} disabled={pending} data-testid="button-submit-login">{pending ? '로그인 중' : '로그인'}</button></div></form><Link href="/teacher/dashboard" className="btn btn-outline" style={{ marginTop: 16, width: '100%' }}>교사 로그인 · 상벌점</Link></div></div>;
}

function ChangePasswordPage() {
  const { admin, refreshAdmin, signOut } = useAuth();
  const [, setLocation] = useLocation();
  const changePassword = useChangeAdminPassword();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const strong = password.length >= 12
    && /[A-Z]/.test(password)
    && /[a-z]/.test(password)
    && /[0-9]/.test(password)
    && /[^A-Za-z0-9]/.test(password);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (!strong) {
      setError('12자 이상이며 영문 대·소문자, 숫자, 특수문자를 모두 포함해주세요.');
      return;
    }
    if (password !== confirm) {
      setError('새 비밀번호 확인이 일치하지 않습니다.');
      return;
    }

    setPending(true);
    try {
      await changePassword.mutateAsync(password);
      await refreshAdmin();
      setLocation('/dashboard');
    } catch (changeError) {
      setError(errText(changeError));
      setPending(false);
    }
  };

  return <div className="landing" style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 20 }}>
    <div style={{ width: '100%', maxWidth: 500 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <Brand />
        <p className="subheading">관리자 계정 첫 로그인</p>
      </div>
      <form className="card card-pad" onSubmit={submit}>
        <div className="eyebrow">보안 설정</div>
        <h1 className="modal-title" style={{ marginTop: 8 }}>새 비밀번호를 설정해주세요</h1>
        <p className="section-copy" style={{ marginTop: 8 }}>
          {admin?.displayName ?? '관리자'} 계정은 임시 비밀번호로 생성되었습니다. 첫 사용 전에 비밀번호를 변경해주세요.
        </p>

        <div className="form-grid" style={{ marginTop: 22 }}>
          <div className="field full">
            <label htmlFor="new-admin-password">새 비밀번호</label>
            <input
              id="new-admin-password"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <span className="muted" style={{ fontSize: 11 }}>12자 이상 · 대문자 · 소문자 · 숫자 · 특수문자 포함</span>
          </div>
          <div className="field full">
            <label htmlFor="confirm-admin-password">새 비밀번호 확인</label>
            <input
              id="confirm-admin-password"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </div>
        </div>

        {error && <p className="danger-text" style={{ fontSize: 12, marginTop: 14 }} role="alert">{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => signOut()}>로그아웃</button>
          <button className="btn btn-primary" disabled={pending || !strong || password !== confirm}>
            {pending ? '변경 중' : '비밀번호 변경 후 시작'}
          </button>
        </div>
      </form>
    </div>
  </div>;
}

function ProtectedRoutes() {
  const { session, admin, loading, adminError, refreshAdmin, signOut } = useAuth();
  if (loading) return <LoadingState />;
  if (!session) return <Redirect to="/sign-in" />;
  if (adminError) return <ErrorState error={new Error('관리자 권한을 확인하지 못했습니다. 다시 시도해 주세요.')} retry={refreshAdmin} />;
  if (!admin) return <div className="app-loading"><div className="error-box"><AlertTriangle size={24} /><p>관리자 권한이 없는 계정입니다. 교사는 교사 페이지를 이용해주세요.</p><Link href="/teacher/dashboard" className="btn btn-primary">교사 페이지</Link><button className="btn btn-outline" onClick={() => signOut()} data-testid="button-no-admin-sign-out"><LogOut size={14} /> 로그아웃</button></div></div>;
  if (!admin.isActive) return <div className="app-loading"><div className="error-box"><ShieldAlert size={24} /><p>비활성화된 관리자 계정입니다. 선도부장에게 문의해주세요.</p><button className="btn btn-outline" onClick={() => signOut()}><LogOut size={14} /> 로그아웃</button></div></div>;
  if (admin.mustChangePassword) return <ChangePasswordPage />;
  if (admin.role === 'COMPUTER') return <AppShell role={admin.role}><Switch>
    <Route path="/computer/entry" component={ComputerPenaltyEntry} />
    <Route path="/computer/pending" component={ComputerPenaltyHistory} />
    <Route><Redirect to="/computer/entry" /></Route>
  </Switch></AppShell>;
  return <AppShell role={admin.role}><Switch>
    <Route path="/dashboard" component={admin.role === 'SASAENG' ? SasaengDashboardPage : DashboardPage} />
    <Route path="/test-profiles/:slug" component={() => <RoleGate role="SEONDO"><TestProfilePage /></RoleGate>} />
    <Route path="/students/:id" component={StudentDetailPage} />
    <Route path="/students" component={() => <RoleGate role="SEONDO"><StudentsPage /></RoleGate>} />
    <Route path="/points/positive/departments" component={() => <LeadGate><DepartmentMeritAdminPage /></LeadGate>} />
    <Route path="/points/positive/items" component={() => <RoleGate role="SEONDO"><PointItemsPage type="POSITIVE" /></RoleGate>} />
    <Route path="/points/positive" component={() => <RoleGate role="SEONDO"><PointEntryPage type="POSITIVE" /></RoleGate>} />
    <Route path="/points/negative/items" component={() => <RoleGate role="SEONDO"><PointItemsPage type="NEGATIVE" /></RoleGate>} />
    <Route path="/points/negative" component={() => <RoleGate role="SEONDO"><PointEntryPage type="NEGATIVE" /></RoleGate>} />
    <Route path="/reflections" component={() => <RoleGate role="SEONDO"><ReflectionsPage /></RoleGate>} />
    <Route path="/reports" component={() => <RoleGate role="SEONDO"><ReportsPage /></RoleGate>} />
    <Route path="/history/import" component={() => <LeadGate><WeeklyImportPage /></LeadGate>} />
    <Route path="/settlement"><Redirect to="/dashboard" /></Route>
    <Route path="/computer/pending" component={() => <RoleGate role="SEONDO"><ComputerPenaltyHistory /></RoleGate>} />
    <Route path="/teacher-records" component={() => <RoleGate role="SEONDO"><TeacherHistory team /></RoleGate>} />
    <Route path="/punishments" component={() => <RoleGate role="SASAENG"><PunishmentsPage /></RoleGate>} />
    <Route path="/admins" component={() => <LeadGate><AdminAccountsPage /></LeadGate>} />
    <Route path="/core-setup" component={() => <LeadGate><CoreSetupPage /></LeadGate>} />
    <Route path="/audit" component={() => <LeadGate><AuditLogPage /></LeadGate>} />
    <Route path="/department-merits"><Redirect to="/points/positive/departments" /></Route>
    <Route path="/point-items"><Redirect to="/points/negative/items" /></Route>
    <Route path="/"><Redirect to="/dashboard" /></Route>
    <Route component={NotFoundInline} /></Switch></AppShell>;
}

function NotFoundInline() {
  return <div className="error-box"><CircleHelp size={28} /><h1 className="section-title">페이지를 찾을 수 없습니다</h1><Link href="/dashboard" className="btn btn-primary" data-testid="link-not-found-dashboard">대시보드로 돌아가기</Link></div>;
}

function TeacherRoute() {
  const { dark, toggle } = useTheme();
  const { admin, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (admin?.role === 'COMPUTER') return <Redirect to="/computer/entry" />;
  return <TeacherPortal themeControl={<ThemeToggle dark={dark} toggle={toggle} iconOnly />} />;
}

function Router() {
  return <Switch><Route path="/teacher/:section" component={TeacherRoute} /><Route path="/teacher" component={TeacherRoute} /><Route path="/sign-in" component={LoginPage} /><Route path="/" component={PublicHome} /><Route component={ProtectedRoutes} /></Switch>;
}

function MissingEnvScreen() {
  return <div className="app-loading"><div className="error-box" style={{ maxWidth: 480 }}><AlertTriangle size={24} /><h1 className="section-title">환경 설정이 필요합니다</h1><p>Supabase 연결 정보(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)가 설정되지 않았습니다.<br />.env 파일을 확인한 뒤 다시 빌드해주세요.</p></div></div>;
}

function App() {
  if (!supabaseConfigured) return <MissingEnvScreen />;
  return <QueryClientProvider client={queryClient}><ThemeProvider><AuthProvider><WouterRouter base={basePath}><Router /></WouterRouter></AuthProvider></ThemeProvider></QueryClientProvider>;
}

export default App;


