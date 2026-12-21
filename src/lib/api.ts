// Thin data layer over supabase-js. Hook names and call shapes mimic the old
// orval-generated client (@workspace/api-client-react) so page components
// changed minimally during the port. Reads go to views, writes to tables/RPCs;
// all business rules live in Postgres.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { supabase } from './supabase';
import { useAuth } from './auth';
import { isDoubleReflection } from './reflection-queue';
import { selectNoticeForDay, previewReflectionStatus, selectLiveReflectionEntries } from './seondo-notice-day';
export { reflectionIsOnNotice } from './reflection-queue';
import type { WeeklySourceRow } from './weekly-import';

export interface HistoryBalance {
  core_student_id: string; student_name: string; student_no: string; homeroom: string; grade: number; is_active: boolean;
  week_start: string; week_end: string; positive_points: number; negative_points: number; net: number;
  incident_count: number | null; source: 'WEEKLY' | 'DAILY'; review_note: string | null;
}
export interface DisciplineHistory {
  rows: HistoryBalance[];
  students: { id: string; name: string; student_no: string; homeroom: string; grade: number; is_active: boolean; admission_date?: string | null; joined_midterm?: boolean | null; left_on?: string | null }[];
  calendar: { week_start: string; kind: 'WEEKLY' | 'NO_SCHOOL'; label: string }[];
  daily_starts_on: string | null;
}
export function useDisciplineHistory(start: string, end: string, studentId?: string) {
  return useQuery({
    queryKey: ['discipline-history', start, end, studentId ?? null], enabled: Boolean(start && end && start <= end),
    queryFn: async (): Promise<DisciplineHistory> => {
      const { data, error } = await supabase.rpc('get_discipline_history', { p_student_id: studentId ?? null, p_start: start, p_end: end });
      if (error) throw new Error(error.message);
      return data as DisciplineHistory;
    },
  });
}
export function useImportDisciplineWeekly() {
  return useMutation({ mutationFn: async (input: { termId: string; source: string; rows: WeeklySourceRow[]; notes: unknown }) => {
    const { data, error } = await supabase.rpc('import_discipline_weekly', { p_term_id: input.termId, p_source_label: input.source, p_rows: input.rows, p_notes: input.notes });
    if (error) throw new Error(error.message);
    return data as { batch_id: string; source_rows: number; balances: number; unlinked: number; reused: boolean };
  }});
}

// ---------------------------------------------------------------------------
// Domain types (hand-written; no codegen)
// ---------------------------------------------------------------------------

export type Role = 'SEONDO' | 'SASAENG' | 'COMPUTER';
export type PointType = 'POSITIVE' | 'NEGATIVE';
export type ReflectionStatus = 'SUBMITTED' | 'MISSING' | 'DOUBLE';
export type DisciplineScope = 'ALL' | 'ELEMENTARY' | 'MIDDLE' | 'HIGH';

export const PUNISHMENT_TYPES = ['운동금지', '간식금지', '면회금지'] as const;
export type PunishmentType = (typeof PUNISHMENT_TYPES)[number];

export interface StudentSummary {
  /** Legacy integer route id until discipline FK cut-over. */
  id: number;
  /** Canonical DICS Core student UUID; null until legacy mapping is complete. */
  coreStudentId: string | null;
  studentNo: string | null;
  name: string;
  grade: number;
  homeroom: string | null;
  createdAt: string;
  updatedAt: string;

  // Lifetime raw totals.
  positivePoints: number;
  negativePoints: number;

  // Current Monday-based week.
  weeklyPositivePoints: number;
  weeklyPenaltyPoints: number;
  weeklyNetPenaltyPoints: number;
  weeklyRecordCount: number;
  physicalTrainingRequired: boolean;
  /** All currently satisfied training rules, never a single prioritized label. */
  physicalTrainingReasons: string[];

  // Current admin-controlled settlement period.
  settlementPeriodId: number | null;
  settlementPeriodLabel: string | null;
  settlementStartsOn: string | null;
  settlementPositivePoints: number;
  settlementPenaltyPoints: number;
  settlementNetPenaltyPoints: number;
  physicalTrainingWeeks: number;
  committeeRequired: boolean;

  /** Legacy compatibility alias. Do not use for new UI. */
  monthlyPenaltyPoints: number;

  punishment: string | null;
  statuses: string[];
}

export type DashboardStudent = Pick<StudentSummary,
  'id' | 'coreStudentId' | 'studentNo' | 'name' | 'grade' | 'homeroom'
  | 'weeklyPositivePoints' | 'weeklyPenaltyPoints' | 'weeklyNetPenaltyPoints'
  | 'physicalTrainingRequired' | 'physicalTrainingReasons' | 'committeeRequired' | 'statuses'>;

export interface StudentDetail extends StudentSummary {
  punishments: Punishment[];
  isActive?: boolean;
}

export interface PointRecordReflection {
  id: number;
  submitted: boolean;
  deadline: string | null;
  submittedAt: string | null;
  status: ReflectionStatus;
}

export interface PointRecord {
  id: number;
  studentId: number;
  coreStudentId: string;
  studentName: string;
  type: PointType;
  item: string;
  points: number;
  recordedAt: string;
  enteredByName: string;
  createdAt: string;
  reflection: PointRecordReflection | null;
}

export interface Reflection {
  id: number;
  pointRecordId: number;
  studentId: number;
  coreStudentId: string;
  studentName: string;
  grade: number;
  homeroom: string | null;
  weekStart: string;
  weeklyNet: number;
  reflectionPages: number | null;
  seondoManaged: boolean;
  seondoNoticeDay: string | null;
  isCurrentStudent: boolean;
  item: string;
  points: number;
  recordedAt: string;
  submitted: boolean;
  submissionDeadline: string;
  dueAt: string;
  actionDueAt: string;
  deadlineChangeReason: string | null;
  submittedAt: string | null;
  status: ReflectionStatus;
  assignedScope: Exclude<DisciplineScope, 'ALL'>;
}

export interface DashboardCounts {
  students: number;
  weeklyTargets: number;
  committeeTargets: number;
  missingReflections: number;
  doubleReflections: number;
  activePunishments: number;
}

export interface Dashboard {
  counts: DashboardCounts;
  students: StudentSummary[];
}

export interface CoreSetupStatus {
  termId: string;
  termCode: string;
  termName: string;
  startsOn: string;
  endsOn: string;
  classCount: number;
  enrollmentCount: number;
  grade9Total: number;
  grade9Assigned: number;
  grade9Pending: number;
}

export interface Grade9Assignment {
  studentId: number;
  coreStudentId: string;
  studentName: string;
  grade: number;
  section: string | null;
  homeroom: string | null;
}

export interface AdminAccount {
  id: number;
  loginId: string;
  displayName: string;
  role: Role;
  disciplineScope: DisciplineScope | null;
  isLead: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  lastPasswordChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isSelf: boolean;
}

export interface ProvisionedAdminCredential {
  adminId: number;
  loginId: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

export interface DisciplineAuditLog {
  id: number;
  actorUserId: string | null;
  actorName: string;
  actorRole: Role | null;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  entityType: string;
  entityId: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
}

export interface DisciplineCoreCutoverStatus {
  stage: string;
  capturedAt: string;
  legacyColumnsRemoved: boolean;
  pointRecordsTotal: number;
  pointRecordsCoreLinked: number;
  pointRecordsMismatch: number;
  punishmentsTotal: number;
  punishmentsCoreLinked: number;
  punishmentsMismatch: number;
  weeklyMismatches: number;
  weeklyPenaltyMismatches: number;
  settlementMismatches: number;
  summaryMismatches: number;
  cutoverCompleted: boolean;
}

export interface DisciplineCoreCalcParity {
  weeklyLegacyRows: number;
  weeklyCoreRows: number;
  weeklyMismatches: number;
  weeklyPenaltyLegacyRows: number;
  weeklyPenaltyCoreRows: number;
  weeklyPenaltyMismatches: number;
  settlementLegacyRows: number;
  settlementCoreRows: number;
  settlementMismatches: number;
}

export interface StudentSummaryCoreParity {
  legacyRows: number;
  coreRows: number;
  mismatches: number;
}

export interface DisciplineCoreFkReadiness {
  pointRecordsTotal: number;
  pointRecordsCoreLinked: number;
  pointRecordsMismatch: number;
  punishmentsTotal: number;
  punishmentsCoreLinked: number;
  punishmentsMismatch: number;
}

export interface CoreMigrationReadiness {
  coreTotal: number;
  activeStudents: number;
  studentNoAssigned: number;
  authLinked: number;
  externalAuthLinked: number;
  termCount: number;
  currentTermCount: number;
  classCount: number;
  currentEnrollmentCount: number;
  danielBridgeCount: number;
}

export interface CoreStudentReadiness {
  coreStudentId: string;
  studentNo: string | null;
  name: string;
  grade: number;
  hasStudentNo: boolean;
  hasAuthLink: boolean;
  hasExternalAuthLink: boolean;
  hasCurrentEnrollment: boolean;
  homeroom: string | null;
  readinessStatus: 'READY' | 'PARTIAL' | 'CORE_ONLY';
}

export interface DepartmentMeritAdmin {
  departmentId: string;
  code: string;
  name: string;
  isActive: boolean;
  ruleId: string | null;
  points: number | null;
  itemLabel: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  currentMemberCount: number;
}

export interface DepartmentCurrentMember {
  membershipId: string;
  departmentId: string;
  coreStudentId: string;
  studentNo: string | null;
  studentName: string;
  grade: number | null;
  homeroom: string | null;
  startsOn: string;
  endsOn: string | null;
}

export interface DepartmentMeritStatus {
  weekStart: string;
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  membershipId: string;
  coreStudentId: string;
  studentNo: string | null;
  studentName: string;
  grade: number | null;
  homeroom: string | null;
  points: number;
  itemLabel: string;
  pointRecordId: number | null;
  generated: boolean;
}

export interface WeeklyDisciplineReport {
  weekStart: string;
  studentId: number;
  coreStudentId: string | null;
  studentNo: string | null;
  studentName: string;
  grade: number;
  homeroom: string | null;
  weeklyPositivePoints: number;
  weeklyPenaltyPoints: number;
  weeklyNetPenaltyPoints: number;
  penaltyIncidentCount: number;
  physicalTrainingRequired: boolean;
  physicalTrainingReasons: string[];
  settlementPeriodId: number | null;
  settlementPeriodLabel: string | null;
  settlementStartsOn: string | null;
  settlementPositivePoints: number;
  settlementPenaltyPoints: number;
  settlementNetPenaltyPoints: number;
  physicalTrainingWeeks: number;
  committeeRequired: boolean;
  statuses: string[];
}

export interface Punishment {
  id: number;
  studentId: number;
  coreStudentId: string;
  studentName: string;
  grade: number;
  types: string[];
  startDate: string;
  endDate: string;
  enteredByName: string;
  violated: boolean;
  createdAt: string;
}

export interface PointItem {
  id: number;
  name: string;
  type: PointType;
  fixedPoints: number | null;
  isFixed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// Write payloads
export interface PointItemInput {
  name: string;
  type: PointType;
  fixedPoints: number | null;
  isFixed: boolean;
  isActive: boolean;
}
export interface PointItemImportRow { name: string; fixedPoints: number | null; }
export interface PointRecordInput {
  coreStudentId: string;
  type: PointType;
  item: string;
  points: number;
  recordedAt: string;
  enteredByName: string;
  /** NEGATIVE only — null/undefined for POSITIVE records. */
  reflectionSubmitted?: boolean | null;
}
export interface PointRecordUpdateInput {
  points: number;
  item: string;
  recordedAt: string;
  enteredByName: string;
  reflectionSubmitted?: boolean | null;
}
export interface PunishmentInput {
  coreStudentId: string;
  types: string[];
  startDate: string;
  endDate: string;
  enteredByName: string;
}

// ---------------------------------------------------------------------------
// DB row shapes (snake_case, exactly as the views/tables return them)
// ---------------------------------------------------------------------------

interface StudentSummaryRow {
  id: number;
  core_student_id: string | null;
  student_no: string | null;
  name: string;
  grade: number;
  homeroom: string | null;
  created_at: string;
  updated_at: string;

  positive_points: number;
  negative_points: number;

  weekly_positive_points: number;
  weekly_penalty_points: number;
  weekly_net_penalty_points: number;
  weekly_record_count: number;
  physical_training_required: boolean;
  physical_training_reasons: string[] | null;

  settlement_period_id: number | null;
  settlement_period_label: string | null;
  settlement_starts_on: string | null;
  settlement_positive_points: number;
  settlement_penalty_points: number;
  settlement_net_penalty_points: number;
  physical_training_weeks: number;
  committee_required: boolean;

  monthly_penalty_points: number;
  punishment: string | null;
  statuses: string[] | null;
}
interface ReflectionRow {
  id: number; point_record_id: number; student_id: number; core_student_id: string; student_name: string;
  homeroom: string | null; week_start: string; weekly_net: number; double_submit_deadline: string; is_current_student: boolean;
  grade: number; item: string; points: number; recorded_at: string; reflection_pages?: number;
  seondo_managed?: boolean; seondo_notice_day?: string | null;
  submitted: boolean; submission_deadline: string; due_at: string;
  deadline_change_reason: string | null; submitted_at: string | null;
  status: ReflectionStatus;
  assigned_scope: Exclude<DisciplineScope, 'ALL'>;
}
interface DashboardCountsRow {
  students: number;
  weekly_targets: number;
  committee_targets: number;
  missing_reflections: number;
  double_reflections: number;
  active_punishments: number;
}

interface CoreSetupStatusRow {
  term_id: string;
  term_code: string;
  term_name: string;
  starts_on: string;
  ends_on: string;
  class_count: number;
  enrollment_count: number;
  grade9_total: number;
  grade9_assigned: number;
  grade9_pending: number;
}

interface Grade9AssignmentRow {
  student_id: number;
  core_student_id: string;
  student_name: string;
  grade: number;
  section: string | null;
  homeroom: string | null;
}

interface DisciplineCoreCutoverStatusRow {
  stage: string;
  captured_at: string;
  legacy_columns_removed: boolean;
  point_records_total: number;
  point_records_core_linked: number;
  point_records_mismatch: number;
  punishments_total: number;
  punishments_core_linked: number;
  punishments_mismatch: number;
  weekly_mismatches: number;
  weekly_penalty_mismatches: number;
  settlement_mismatches: number;
  summary_mismatches: number;
  cutover_completed: boolean;
}

interface DisciplineCoreCalcParityRow {
  weekly_legacy_rows: number;
  weekly_core_rows: number;
  weekly_mismatches: number;
  weekly_penalty_legacy_rows: number;
  weekly_penalty_core_rows: number;
  weekly_penalty_mismatches: number;
  settlement_legacy_rows: number;
  settlement_core_rows: number;
  settlement_mismatches: number;
}

interface StudentSummaryCoreParityRow {
  legacy_rows: number;
  core_rows: number;
  mismatches: number;
}

interface DisciplineCoreFkReadinessRow {
  point_records_total: number;
  point_records_core_linked: number;
  point_records_mismatch: number;
  punishments_total: number;
  punishments_core_linked: number;
  punishments_mismatch: number;
}

interface CoreMigrationReadinessRow {
  core_total: number;
  active_students: number;
  student_no_assigned: number;
  auth_linked: number;
  term_count: number;
  external_auth_linked: number;
  current_term_count: number;
  class_count: number;
  current_enrollment_count: number;
  daniel_bridge_count: number;
}

interface CoreStudentReadinessRow {
  core_student_id: string;
  student_no: string | null;
  name: string;
  grade: number;
  has_student_no: boolean;
  has_auth_link: boolean;
  has_current_enrollment: boolean;
  has_external_auth_link: boolean;
  homeroom: string | null;
  readiness_status: 'READY' | 'PARTIAL' | 'CORE_ONLY';
}

interface AdminAccountRow {
  id: number;
  login_id: string;
  display_name: string;
  role: Role;
  discipline_scope: DisciplineScope | null;
  is_lead: boolean;
  is_active: boolean;
  must_change_password: boolean;
  last_password_changed_at: string | null;
  created_at: string;
  updated_at: string;
  is_self: boolean;
}

interface DisciplineAuditLogRow {
  id: number;
  actor_user_id: string | null;
  actor_name: string;
  actor_role: Role | null;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  entity_type: string;
  entity_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

interface DepartmentMeritAdminRow {
  department_id: string;
  code: string;
  name: string;
  is_active: boolean;
  rule_id: string | null;
  points: number | null;
  item_label: string | null;
  effective_from: string | null;
  effective_to: string | null;
  current_member_count: number;
}

interface DepartmentCurrentMemberRow {
  membership_id: string;
  department_id: string;
  core_student_id: string;
  student_no: string | null;
  student_name: string;
  grade: number | null;
  homeroom: string | null;
  starts_on: string;
  ends_on: string | null;
}

interface DepartmentMeritStatusRow {
  week_start: string;
  department_id: string;
  department_code: string;
  department_name: string;
  membership_id: string;
  core_student_id: string;
  student_no: string | null;
  student_name: string;
  grade: number | null;
  homeroom: string | null;
  points: number;
  item_label: string;
  point_record_id: number | null;
  generated: boolean;
}

interface WeeklyDisciplineReportRow {
  week_start: string;
  student_id: number;
  core_student_id: string | null;
  student_no: string | null;
  student_name: string;
  grade: number;
  homeroom: string | null;
  weekly_positive_points: number;
  weekly_penalty_points: number;
  weekly_net_penalty_points: number;
  penalty_incident_count: number;
  physical_training_required: boolean;
  physical_training_reasons: string[] | null;
  settlement_period_id: number | null;
  settlement_period_label: string | null;
  settlement_starts_on: string | null;
  settlement_positive_points: number;
  settlement_penalty_points: number;
  settlement_net_penalty_points: number;
  physical_training_weeks: number;
  committee_required: boolean;
  statuses: string[] | null;
}
interface PunishmentRow {
  id: number; student_id: number; core_student_id: string; student_name: string; grade: number;
  types: string[] | null; start_date: string; end_date: string;
  entered_by_name: string; violated: boolean; created_at: string;
}
interface PointRecordRow {
  id: number; student_id: number; core_student_id: string; student_name: string; type: PointType;
  item: string; points: number; recorded_at: string; entered_by_name: string;
  created_at: string; reflection_id: number | null;
  reflection_submitted: boolean | null; reflection_deadline: string | null;
  reflection_submitted_at: string | null; reflection_status: ReflectionStatus | null;
}
interface PointItemRow {
  id: number; name: string; type: PointType; fixed_points: number | null;
  is_fixed: boolean; is_active: boolean; created_at: string; updated_at: string;
}

// ---------------------------------------------------------------------------
// Mappers (snake_case rows → camelCase app types)
// ---------------------------------------------------------------------------

type DashboardStudentRow = Pick<StudentSummaryRow,
  'id' | 'core_student_id' | 'student_no' | 'name' | 'grade' | 'homeroom'
  | 'weekly_positive_points' | 'weekly_penalty_points' | 'weekly_net_penalty_points'
  | 'physical_training_required' | 'physical_training_reasons' | 'committee_required' | 'statuses'>;

function mapDashboardStudent(row: DashboardStudentRow): DashboardStudent {
  return {
    id: row.id,
    coreStudentId: row.core_student_id,
    studentNo: row.student_no,
    name: row.name,
    grade: row.grade,
    homeroom: row.homeroom,
    weeklyPositivePoints: row.weekly_positive_points,
    weeklyPenaltyPoints: row.weekly_penalty_points,
    weeklyNetPenaltyPoints: row.weekly_net_penalty_points,
    physicalTrainingRequired: row.physical_training_required,
    physicalTrainingReasons: row.physical_training_reasons ?? [],
    committeeRequired: row.committee_required,
    statuses: row.statuses ?? [],
  };
}

function mapStudent(row: StudentSummaryRow): StudentSummary {
  return {
    ...mapDashboardStudent(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,

    positivePoints: row.positive_points,
    negativePoints: row.negative_points,

    weeklyRecordCount: row.weekly_record_count,

    settlementPeriodId: row.settlement_period_id,
    settlementPeriodLabel: row.settlement_period_label,
    settlementStartsOn: row.settlement_starts_on,
    settlementPositivePoints: row.settlement_positive_points,
    settlementPenaltyPoints: row.settlement_penalty_points,
    settlementNetPenaltyPoints: row.settlement_net_penalty_points,
    physicalTrainingWeeks: row.physical_training_weeks,

    monthlyPenaltyPoints: row.monthly_penalty_points,
    punishment: row.punishment,
  };
}

function mapReflection(row: ReflectionRow): Reflection {
  return {
    id: row.id,
    pointRecordId: row.point_record_id,
    studentId: row.student_id,
    coreStudentId: row.core_student_id,
    studentName: row.student_name,
    grade: row.grade,
    homeroom: row.homeroom,
    weekStart: row.week_start,
    weeklyNet: row.weekly_net,
    reflectionPages: row.reflection_pages ?? null,
    seondoManaged: row.seondo_managed ?? false,
    seondoNoticeDay: row.seondo_notice_day ?? null,
    isCurrentStudent: row.is_current_student,
    item: row.item,
    points: row.points,
    recordedAt: row.recorded_at,
    submitted: row.submitted,
    submissionDeadline: row.submission_deadline,
    dueAt: row.due_at,
    actionDueAt: isDoubleReflection({ status: row.status, dueAt: row.due_at, submittedAt: row.submitted_at }) ? row.double_submit_deadline : row.due_at,
    deadlineChangeReason: row.deadline_change_reason,
    submittedAt: row.submitted_at,
    status: row.status,
    assignedScope: row.assigned_scope,
  };
}

function mapAdminAccount(row: AdminAccountRow): AdminAccount {
  return {
    id: row.id,
    loginId: row.login_id,
    displayName: row.display_name,
    role: row.role,
    disciplineScope: row.discipline_scope,
    isLead: row.is_lead,
    isActive: row.is_active,
    mustChangePassword: row.must_change_password,
    lastPasswordChangedAt: row.last_password_changed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isSelf: row.is_self,
  };
}

function mapDisciplineAuditLog(row: DisciplineAuditLogRow): DisciplineAuditLog {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    createdAt: row.created_at,
  };
}

function mapDisciplineCoreCutoverStatus(row: DisciplineCoreCutoverStatusRow): DisciplineCoreCutoverStatus {
  return {
    stage: row.stage,
    capturedAt: row.captured_at,
    legacyColumnsRemoved: row.legacy_columns_removed,
    pointRecordsTotal: row.point_records_total,
    pointRecordsCoreLinked: row.point_records_core_linked,
    pointRecordsMismatch: row.point_records_mismatch,
    punishmentsTotal: row.punishments_total,
    punishmentsCoreLinked: row.punishments_core_linked,
    punishmentsMismatch: row.punishments_mismatch,
    weeklyMismatches: row.weekly_mismatches,
    weeklyPenaltyMismatches: row.weekly_penalty_mismatches,
    settlementMismatches: row.settlement_mismatches,
    summaryMismatches: row.summary_mismatches,
    cutoverCompleted: row.cutover_completed,
  };
}

function mapDisciplineCoreCalcParity(row: DisciplineCoreCalcParityRow): DisciplineCoreCalcParity {
  return {
    weeklyLegacyRows: row.weekly_legacy_rows,
    weeklyCoreRows: row.weekly_core_rows,
    weeklyMismatches: row.weekly_mismatches,
    weeklyPenaltyLegacyRows: row.weekly_penalty_legacy_rows,
    weeklyPenaltyCoreRows: row.weekly_penalty_core_rows,
    weeklyPenaltyMismatches: row.weekly_penalty_mismatches,
    settlementLegacyRows: row.settlement_legacy_rows,
    settlementCoreRows: row.settlement_core_rows,
    settlementMismatches: row.settlement_mismatches,
  };
}

function mapStudentSummaryCoreParity(row: StudentSummaryCoreParityRow): StudentSummaryCoreParity {
  return {
    legacyRows: row.legacy_rows,
    coreRows: row.core_rows,
    mismatches: row.mismatches,
  };
}

function mapDisciplineCoreFkReadiness(row: DisciplineCoreFkReadinessRow): DisciplineCoreFkReadiness {
  return {
    pointRecordsTotal: row.point_records_total,
    pointRecordsCoreLinked: row.point_records_core_linked,
    pointRecordsMismatch: row.point_records_mismatch,
    punishmentsTotal: row.punishments_total,
    punishmentsCoreLinked: row.punishments_core_linked,
    punishmentsMismatch: row.punishments_mismatch,
  };
}

function mapCoreMigrationReadiness(row: CoreMigrationReadinessRow): CoreMigrationReadiness {
  return {
    coreTotal: row.core_total,
    activeStudents: row.active_students,
    studentNoAssigned: row.student_no_assigned,
    authLinked: row.auth_linked,
    externalAuthLinked: row.external_auth_linked,
    termCount: row.term_count,
    currentTermCount: row.current_term_count,
    classCount: row.class_count,
    currentEnrollmentCount: row.current_enrollment_count,
    danielBridgeCount: row.daniel_bridge_count,
  };
}

function mapCoreStudentReadiness(row: CoreStudentReadinessRow): CoreStudentReadiness {
  return {
    coreStudentId: row.core_student_id,
    studentNo: row.student_no,
    name: row.name,
    grade: row.grade,
    hasStudentNo: row.has_student_no,
    hasAuthLink: row.has_auth_link,
    hasExternalAuthLink: row.has_external_auth_link,
    hasCurrentEnrollment: row.has_current_enrollment,
    homeroom: row.homeroom,
    readinessStatus: row.readiness_status,
  };
}

function mapDepartmentMeritAdmin(row: DepartmentMeritAdminRow): DepartmentMeritAdmin {
  return {
    departmentId: row.department_id,
    code: row.code,
    name: row.name,
    isActive: row.is_active,
    ruleId: row.rule_id,
    points: row.points,
    itemLabel: row.item_label,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    currentMemberCount: row.current_member_count,
  };
}

function mapDepartmentCurrentMember(row: DepartmentCurrentMemberRow): DepartmentCurrentMember {
  return {
    membershipId: row.membership_id,
    departmentId: row.department_id,
    coreStudentId: row.core_student_id,
    studentNo: row.student_no,
    studentName: row.student_name,
    grade: row.grade,
    homeroom: row.homeroom,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
  };
}

function mapDepartmentMeritStatus(row: DepartmentMeritStatusRow): DepartmentMeritStatus {
  return {
    weekStart: row.week_start,
    departmentId: row.department_id,
    departmentCode: row.department_code,
    departmentName: row.department_name,
    membershipId: row.membership_id,
    coreStudentId: row.core_student_id,
    studentNo: row.student_no,
    studentName: row.student_name,
    grade: row.grade,
    homeroom: row.homeroom,
    points: row.points,
    itemLabel: row.item_label,
    pointRecordId: row.point_record_id,
    generated: row.generated,
  };
}

function mapWeeklyDisciplineReport(row: WeeklyDisciplineReportRow): WeeklyDisciplineReport {
  return {
    weekStart: row.week_start,
    studentId: row.student_id,
    coreStudentId: row.core_student_id,
    studentNo: row.student_no,
    studentName: row.student_name,
    grade: row.grade,
    homeroom: row.homeroom,
    weeklyPositivePoints: row.weekly_positive_points,
    weeklyPenaltyPoints: row.weekly_penalty_points,
    weeklyNetPenaltyPoints: row.weekly_net_penalty_points,
    penaltyIncidentCount: row.penalty_incident_count,
    physicalTrainingRequired: row.physical_training_required,
    physicalTrainingReasons: row.physical_training_reasons ?? [],
    settlementPeriodId: row.settlement_period_id,
    settlementPeriodLabel: row.settlement_period_label,
    settlementStartsOn: row.settlement_starts_on,
    settlementPositivePoints: row.settlement_positive_points,
    settlementPenaltyPoints: row.settlement_penalty_points,
    settlementNetPenaltyPoints: row.settlement_net_penalty_points,
    physicalTrainingWeeks: row.physical_training_weeks,
    committeeRequired: row.committee_required,
    statuses: row.statuses ?? [],
  };
}

function mapCoreSetupStatus(row: CoreSetupStatusRow): CoreSetupStatus {
  return {
    termId: row.term_id,
    termCode: row.term_code,
    termName: row.term_name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    classCount: row.class_count,
    enrollmentCount: row.enrollment_count,
    grade9Total: row.grade9_total,
    grade9Assigned: row.grade9_assigned,
    grade9Pending: row.grade9_pending,
  };
}

function mapGrade9Assignment(row: Grade9AssignmentRow): Grade9Assignment {
  return {
    studentId: row.student_id,
    coreStudentId: row.core_student_id,
    studentName: row.student_name,
    grade: row.grade,
    section: row.section,
    homeroom: row.homeroom,
  };
}

function mapPunishment(row: PunishmentRow): Punishment {
  return {
    id: row.id,
    studentId: row.student_id,
    coreStudentId: row.core_student_id,
    studentName: row.student_name,
    grade: row.grade,
    types: row.types ?? [],
    startDate: row.start_date,
    endDate: row.end_date,
    enteredByName: row.entered_by_name,
    violated: row.violated,
    createdAt: row.created_at,
  };
}

function mapPointRecord(row: PointRecordRow): PointRecord {
  return {
    id: row.id,
    studentId: row.student_id,
    coreStudentId: row.core_student_id,
    studentName: row.student_name,
    type: row.type,
    item: row.item,
    points: row.points,
    recordedAt: row.recorded_at,
    enteredByName: row.entered_by_name,
    createdAt: row.created_at,
    reflection: row.reflection_id == null ? null : {
      id: row.reflection_id,
      submitted: row.reflection_submitted ?? false,
      deadline: row.reflection_deadline,
      submittedAt: row.reflection_submitted_at,
      status: row.reflection_status ?? 'MISSING',
    },
  };
}

function mapPointItem(row: PointItemRow): PointItem {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    fixedPoints: row.fixed_points,
    isFixed: row.is_fixed,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** PostgREST errors (incl. RPC business-rule failures) carry Korean messages
 *  in error.message — throw them so react-query surfaces them to the toast. */
function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data == null) throw new Error('요청을 처리하지 못했습니다.');
  return result.data;
}

// ---------------------------------------------------------------------------
// Query keys (names kept from the orval client for minimal page diffs)
// ---------------------------------------------------------------------------

export const getGetDashboardQueryKey = () => ['dashboard'] as const;
export const getListStudentsQueryKey = () => ['students'] as const;
export const getDisciplineRosterQueryKey = () => ['discipline-roster'] as const;
export const getGetStudentQueryKey = (studentRef: string) => ['students', studentRef] as const;
export type PointRecordListParams = {
  studentRef: string;
  limit?: number;
  type?: PointType;
  startsOn?: string;
  endsOn?: string;
  order?: 'ASC' | 'DESC';
};
export const getListPointRecordsQueryKey = (params: PointRecordListParams) =>
  ['point-records', params] as const;
export const getListPointItemsQueryKey = (params?: { type?: PointType; includeInactive?: boolean }) =>
  ['point-items', params ?? {}] as const;
export const getListReflectionsQueryKey = () => ['reflections'] as const;
export const getListPunishmentsQueryKey = () => ['punishments'] as const;
export const getWeeklyDisciplineReportQueryKey = () => ['reports', 'weekly'] as const;
export const getDepartmentMeritStatusQueryKey = () => ['department-merits', 'current-week'] as const;
export const getDepartmentMeritAdminQueryKey = () => ['department-merits', 'admin'] as const;
export const getDepartmentMembersQueryKey = () => ['department-merits', 'members'] as const;
export const getCoreMigrationReadinessQueryKey = () => ['core', 'migration-readiness'] as const;
export const getDisciplineCoreFkReadinessQueryKey = () => ['core', 'discipline-fk-readiness'] as const;
export const getDisciplineCoreCalcParityQueryKey = () => ['core', 'discipline-calc-parity'] as const;
export const getDisciplineCoreCutoverStatusQueryKey = () => ['core', 'discipline-cutover-status'] as const;
export const getStudentSummaryCoreParityQueryKey = () => ['core', 'student-summary-parity'] as const;
export const getCoreStudentReadinessQueryKey = () => ['core', 'student-readiness'] as const;
export const getDisciplineAuditLogsQueryKey = () => ['audit-logs', 'discipline'] as const;
export const getAdminAccountsQueryKey = () => ['admin-accounts'] as const;
export const getCoreSetupStatusQueryKey = () => ['core-setup', 'status'] as const;
export const getGrade9AssignmentsQueryKey = () => ['core-setup', 'grade9'] as const;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

function retryDisciplineRead(failureCount: number, error: Error) {
  return failureCount < 1 && !/statement timeout/i.test(error.message);
}

async function fetchStudentSummaries(): Promise<StudentSummary[]> {
  const rows = unwrap<StudentSummaryRow[]>(
    await supabase.from('v_student_summary').select('*').order('weekly_net_penalty_points', { ascending: false }),
  );
  return rows.map(mapStudent);
}

export function useListDashboardStudents() {
  const { session, admin } = useAuth();
  return useQuery({
    queryKey: [...getListStudentsQueryKey(), 'summary', session?.user.id, admin?.disciplineScope],
    enabled: Boolean(session && admin),
    queryFn: async ({ signal }) => {
      const rows = unwrap<DashboardStudentRow[]>(
        await supabase.from('v_student_summary').select(
          'id, core_student_id, student_no, name, grade, homeroom, weekly_positive_points, weekly_penalty_points, weekly_net_penalty_points, physical_training_required, physical_training_reasons, committee_required, statuses',
        ).order('weekly_net_penalty_points', { ascending: false }).abortSignal(signal),
      );
      return rows.map(mapDashboardStudent);
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: retryDisciplineRead,
  });
}

type DisciplineRosterRow = {
  legacy_student_id: number;
  core_student_id: string | null;
  student_no: string | null;
  name: string;
  grade: number;
  homeroom: string | null;
};

export function useDisciplineRoster() {
  const { session } = useAuth();
  return useQuery({
    queryKey: [...getDisciplineRosterQueryKey(), session?.user.id],
    enabled: Boolean(session),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const rows = unwrap<DisciplineRosterRow[]>(
        await supabase.from('v_discipline_students')
          .select('legacy_student_id, core_student_id, student_no, name, grade, homeroom')
          .order('name').order('legacy_student_id').abortSignal(signal),
      );
      return rows.map((row) => ({
        id: row.legacy_student_id,
        coreStudentId: row.core_student_id,
        studentNo: row.student_no,
        name: row.name,
        grade: row.grade,
        homeroom: row.homeroom,
      }));
    },
  });
}

export function useGetDashboard() {
  return useQuery({
    queryKey: getGetDashboardQueryKey(),
    refetchInterval: 60_000, // KST date boundary may activate overdue-paper training without another write.
    queryFn: async (): Promise<Dashboard> => {
      const [countsRes, students] = await Promise.all([
        supabase.from('v_dashboard_counts').select('*').single(),
        fetchStudentSummaries(),
      ]);
      const counts = unwrap<DashboardCountsRow>(countsRes as { data: DashboardCountsRow | null; error: { message: string } | null });
      return {
        counts: {
          students: counts.students,
          weeklyTargets: counts.weekly_targets,
          committeeTargets: counts.committee_targets,
          missingReflections: counts.missing_reflections,
          doubleReflections: counts.double_reflections,
          activePunishments: counts.active_punishments,
        },
        students,
      };
    },
  });
}

function isLegacyStudentRef(studentRef: string) {
  return /^\d+$/.test(studentRef);
}

export function useGetStudent(studentRef: string) {
  return useQuery({
    queryKey: getGetStudentQueryKey(studentRef),
    retry: retryDisciplineRead,
    queryFn: async ({ signal }): Promise<StudentDetail> => {
      const legacy = isLegacyStudentRef(studentRef);

      let summaryQuery = supabase.from('v_student_summary').select('*');
      summaryQuery = legacy
        ? summaryQuery.eq('id', Number(studentRef))
        : summaryQuery.eq('core_student_id', studentRef);

      let punishmentQuery = supabase.from('v_punishments').select('*');
      punishmentQuery = legacy
        ? punishmentQuery.eq('student_id', Number(studentRef))
        : punishmentQuery.eq('core_student_id', studentRef);

      const [summaryRes, punishmentsRes] = await Promise.all([
        summaryQuery.abortSignal(signal).maybeSingle(),
        punishmentQuery.order('created_at', { ascending: false }).abortSignal(signal),
      ]);

      if (!summaryRes.error && !summaryRes.data && !legacy) {
        const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
        const { data, error } = await supabase.rpc('get_discipline_history', { p_student_id: studentRef, p_start: date, p_end: date });
        if (error) throw new Error(error.message);
        const person = (data as DisciplineHistory)?.students[0];
        if (!person) throw new Error('조회 가능한 학생 이력이 없습니다.');
        return {
          id: 0, coreStudentId: person.id, studentNo: person.student_no, name: person.name, grade: person.grade, homeroom: person.homeroom,
          createdAt: '', updatedAt: '', isActive: false, positivePoints: 0, negativePoints: 0,
          weeklyPositivePoints: 0, weeklyPenaltyPoints: 0, weeklyNetPenaltyPoints: 0, weeklyRecordCount: 0, physicalTrainingRequired: false, physicalTrainingReasons: [],
          settlementPeriodId: null, settlementPeriodLabel: null, settlementStartsOn: null, settlementPositivePoints: 0, settlementPenaltyPoints: 0,
          settlementNetPenaltyPoints: 0, physicalTrainingWeeks: 0, committeeRequired: false, monthlyPenaltyPoints: 0, punishment: null,
          statuses: ['현재 명부 제외 · 과거 이력'], punishments: unwrap<PunishmentRow[]>(punishmentsRes).map(mapPunishment),
        };
      }
      const summary = unwrap<StudentSummaryRow>(summaryRes as { data: StudentSummaryRow | null; error: { message: string } | null });
      const punishments = unwrap<PunishmentRow[]>(punishmentsRes);
      return { ...mapStudent(summary), punishments: punishments.map(mapPunishment) };
    },
    enabled: studentRef.length > 0,
  });
}

export function useListPointRecords(params: PointRecordListParams) {
  return useQuery({
    queryKey: getListPointRecordsQueryKey(params),
    queryFn: async (): Promise<PointRecord[]> => {
      const legacy = isLegacyStudentRef(params.studentRef);
      let query = supabase.from('v_point_records').select('*');
      query = legacy
        ? query.eq('student_id', Number(params.studentRef))
        : query.eq('core_student_id', params.studentRef);

      if (params.type) query = query.eq('type', params.type);
      if (params.startsOn) query = query.gte('recorded_at', params.startsOn);
      if (params.endsOn) query = query.lte('recorded_at', params.endsOn);

      const rows = unwrap<PointRecordRow[]>(
        await query
          .order('recorded_at', { ascending: params.order === 'ASC' })
          .order('id', { ascending: params.order === 'ASC' })
          .limit(params.limit ?? 100),
      );
      return rows.map(mapPointRecord);
    },
    enabled: params.studentRef.length > 0,
  });
}

/** Read-only archive. Page through every row; never silently truncate at the
 * PostgREST row limit. Recorded dates, not creation dates, define the period. */
export function usePointRecordArchive(startsOn: string, endsOn: string, studentId?: string, enabled = true) {
  return useQuery({
    queryKey: ['point-record-archive', startsOn, endsOn, studentId ?? null],
    enabled: enabled && Boolean(startsOn && endsOn && startsOn <= endsOn),
    queryFn: async (): Promise<PointRecord[]> => {
      const rows: PointRecordRow[] = [];
      const size = 500;
      for (let offset = 0; ; offset += size) {
        let query = supabase.from('v_point_records').select('*').gte('recorded_at', startsOn).lte('recorded_at', endsOn);
        if (studentId) query = query.eq('core_student_id', studentId);
        const page = unwrap<PointRecordRow[]>(await query
          .order('recorded_at', { ascending: false }).order('id', { ascending: false })
          .range(offset, offset + size - 1));
        rows.push(...page);
        if (page.length < size) break;
      }
      return rows.map(mapPointRecord);
    },
  });
}

export function useListPointItems(params?: { type?: PointType; includeInactive?: boolean }) {
  return useQuery({
    queryKey: getListPointItemsQueryKey(params),
    queryFn: async (): Promise<PointItem[]> => {
      let query = supabase.from('point_items').select('*');
      if (params?.type) query = query.eq('type', params.type);
      if (!params?.includeInactive) query = query.eq('is_active', true);
      const rows = unwrap<PointItemRow[]>(await query.order('created_at', { ascending: true }));
      return rows.map(mapPointItem);
    },
  });
}

export interface SeondoNoticeEntry {
  reflection_id: number;
  point_record_id: number;
  core_student_id: string;
  student_id: number;
  student_name: string;
  grade: number;
  homeroom: string | null;
  item: string;
  occurred_on: string;
  points: number;
  pages: number;
  is_double: boolean;
  due_at: string;
  first_due_at?: string;
  double_due_at?: string;
}

export interface SeondoNotice {
  notice_day: string;
  blocked_by_unpublished_day: string | null;
  active: boolean;
  managed_date: boolean;
  batch: { day: string; cutoff_at: string; published_at: string | null } | null;
  entries: SeondoNoticeEntry[];
  // Live, read-only calculated pages. No merit points are consumed until cutoff.
  preview_entries?: SeondoNoticeEntry[];
  live_entries?: SeondoNoticeEntry[] | null;
  pending_after_cutoff_count?: number;
}

export function useSeondoNotice(day: string, enabled = true) {
  const { session, admin } = useAuth();
  return useQuery({
    queryKey: ['seondo-notice', session?.user.id, day, admin?.disciplineScope],
    enabled: enabled && Boolean(day && session && admin),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: retryDisciplineRead,
    queryFn: async ({ signal }): Promise<SeondoNotice> => {
      const { data, error } = await supabase.rpc('get_seondo_notice', { p_day: day }).abortSignal(signal);
      if (error) throw new Error(error.message);
      const notice = data as SeondoNotice;
      if (!notice || !selectNoticeForDay(notice, day, true).valid) {
        throw new Error('공지 요청 날짜와 서버 응답 날짜가 다릅니다. 이전 명단의 표시와 인쇄를 중단했습니다.');
      }
      return notice;
    },
  });
}

export function useSeondoNoticeAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (publish: boolean) => {
      const { error } = await supabase.rpc('seondo_notice_action', { p_publish: publish });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['seondo-notice'] }),
        queryClient.invalidateQueries({ queryKey: getListReflectionsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: ['homeroom-portal'] }),
      ]);
    },
  });
}

export interface SeondoSettlement {
  period_start: string;
  closes_at: string;
  delivered_at: string | null;
  students: { name: string; grade: number; homeroom: string | null; net?: number; reasons?: string[]; count?: number }[];
}

export function useSeondoSettlement(kind: 'WEEKLY' | 'MONTHLY', period: string | null, enabled: boolean) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['seondo-settlement', session?.user.id, kind, period],
    enabled: Boolean(session && enabled),
    refetchInterval: 60_000,
    queryFn: async (): Promise<SeondoSettlement | null> => {
      const { data, error } = await supabase.rpc('get_seondo_settlements', { p_kind: kind, p_period: period });
      if (error) throw new Error(error.message);
      return data as SeondoSettlement | null;
    },
  });
}

export function useSeondoCommitteeAccess() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['seondo-committee-access', session?.user.id],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('can_read_seondo_committee');
      if (error) throw new Error(error.message);
      return data === true;
    },
  });
}

// The dashboard, reflection management, and print notice all use one current
// read model. Historic reflections stay in v_reflections; unposted current
// penalties are overlaid from the same read-only notice calculation as print.
function mergeCurrentSeondoReflections(reflections: Reflection[], notice: SeondoNotice, noticeDay: string): Reflection[] {
  if (!notice.managed_date) return reflections;
  const entries = selectLiveReflectionEntries(notice, noticeDay);
  if (!entries.length) return reflections;

  const rows = new Map(reflections.map(row => [row.id, row]));
  for (const entry of entries) {
    const previous = rows.get(entry.reflection_id);
    const pages = entry.is_double ? entry.pages / 2 : entry.pages;
    if (previous) {
      // A submitted reflection must never be revived by an older notice snapshot.
      if (previous.submitted) continue;
      rows.set(entry.reflection_id, {
        ...previous,
        reflectionPages: pages,
        seondoNoticeDay: noticeDay,
        dueAt: entry.first_due_at ?? previous.dueAt,
        actionDueAt: entry.due_at,
        // The server preserves the original first deadline across daily notices.
        status: previewReflectionStatus(entry.is_double),
      });
      continue;
    }
    const dueDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(entry.first_due_at ?? entry.due_at));
    const eventDate = new Date(entry.occurred_on + 'T00:00:00Z');
    eventDate.setUTCDate(eventDate.getUTCDate() - (eventDate.getUTCDay() + 6) % 7);
    const grade = entry.grade;
    const scope: Exclude<DisciplineScope, 'ALL'> =
      grade <= 6 ? 'ELEMENTARY' : grade <= 8 ? 'MIDDLE' : 'HIGH';
    rows.set(entry.reflection_id, {
      id: entry.reflection_id,
      pointRecordId: entry.point_record_id,
      studentId: entry.student_id,
      coreStudentId: entry.core_student_id,
      studentName: entry.student_name,
      grade,
      homeroom: entry.homeroom,
      weekStart: eventDate.toISOString().slice(0, 10),
      weeklyNet: 0,
      reflectionPages: pages,
      seondoManaged: Boolean(notice.batch?.published_at),
      seondoNoticeDay: noticeDay,
      isCurrentStudent: true,
      item: entry.item,
      points: entry.points,
      recordedAt: entry.occurred_on,
      submitted: false,
      submissionDeadline: dueDay,
      dueAt: entry.first_due_at ?? entry.due_at,
      actionDueAt: entry.due_at,
      deadlineChangeReason: null,
      submittedAt: null,
      status: entry.is_double ? 'DOUBLE' : 'MISSING',
      assignedScope: scope,
    });
  }
  return Array.from(rows.values()).sort((a, b) =>
    b.recordedAt.localeCompare(a.recordedAt) || b.id - a.id);
}

export function useListReflections(notice?: SeondoNotice, enabled = true) {
  const { session, admin } = useAuth();
  const select = useCallback((rows: Reflection[]) => notice
    ? mergeCurrentSeondoReflections(rows, notice, notice.notice_day) : rows, [notice]);
  return useQuery({
    queryKey: [...getListReflectionsQueryKey(), session?.user.id, admin?.disciplineScope],
    enabled: enabled && Boolean(session && admin),
    refetchInterval: 60_000, // Deadline-derived status can change while the console stays open.
    staleTime: 30_000,
    retry: retryDisciplineRead,
    select,
    queryFn: async ({ signal }): Promise<Reflection[]> => {
      const pageSize = 500;
      const reflections: Reflection[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const rows = unwrap<ReflectionRow[]>(
          await supabase.from('v_reflections').select('*')
            .eq('is_current_student', true)
            .order('recorded_at', { ascending: false })
            .order('id', { ascending: false })
            .range(offset, offset + pageSize - 1).abortSignal(signal),
        );
        reflections.push(...rows.map(mapReflection));
        if (rows.length < pageSize) break;
      }
      return reflections;
    },
  });
}

export function useListPunishments() {
  return useQuery({
    queryKey: getListPunishmentsQueryKey(),
    queryFn: async (): Promise<Punishment[]> => {
      const rows = unwrap<PunishmentRow[]>(
        await supabase.from('v_punishments').select('*').order('created_at', { ascending: false }),
      );
      return rows.map(mapPunishment);
    },
  });
}

export function useAdminAccounts() {
  return useQuery({
    queryKey: getAdminAccountsQueryKey(),
    queryFn: async (): Promise<AdminAccount[]> => {
      const rows = unwrap<AdminAccountRow[]>(
        await supabase
          .from('v_admin_accounts')
          .select('*')
          .order('is_active', { ascending: false })
          .order('display_name', { ascending: true }),
      );
      return rows.map(mapAdminAccount);
    },
  });
}

export function useProvisionAdminAccount() {
  return useMutation({
    mutationFn: async ({
      loginId,
      displayName,
      role,
      disciplineScope,
      isLead,
    }: {
      loginId: string;
      displayName: string;
      role: Role;
      disciplineScope: DisciplineScope | null;
      isLead: boolean;
    }): Promise<ProvisionedAdminCredential> => {
      const { data, error } = await supabase.functions.invoke('provision-admin-account', {
        body: { loginId, displayName, role, disciplineScope, isLead },
      });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== 'object') throw new Error('계정 생성 응답을 확인할 수 없습니다.');
      if ('error' in data && data.error) throw new Error(String(data.error));
      return data as ProvisionedAdminCredential;
    },
  });
}

export function useUpdateAdminProfile() {
  return useMutation({
    mutationFn: async ({
      adminId,
      displayName,
      role,
      disciplineScope,
      isLead,
      isActive,
    }: {
      adminId: number;
      displayName: string;
      role: Role;
      disciplineScope: DisciplineScope | null;
      isLead: boolean;
      isActive: boolean;
    }) => {
      const { error } = await supabase.rpc('update_admin_profile', {
        p_admin_id: adminId,
        p_display_name: displayName,
        p_role: role,
        p_scope: disciplineScope,
        p_is_lead: isLead,
        p_is_active: isActive,
      });
      if (error) throw new Error(error.message);
    },
  });
}

export function useChangeAdminPassword() {
  return useMutation({
    mutationFn: async (password: string) => {
      const { data, error } = await supabase.functions.invoke('change-admin-password', {
        body: { password },
      });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== 'object') throw new Error('비밀번호 변경 응답을 확인할 수 없습니다.');
      if ('error' in data && data.error) throw new Error(String(data.error));
      return data as { ok: boolean; passwordChanged: boolean };
    },
  });
}

export function useDisciplineAuditLogs() {
  return useQuery({
    queryKey: getDisciplineAuditLogsQueryKey(),
    queryFn: async (): Promise<DisciplineAuditLog[]> => {
      const rows = unwrap<DisciplineAuditLogRow[]>(
        await supabase
          .from('v_discipline_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      );
      return rows.map(mapDisciplineAuditLog);
    },
  });
}

export function useDisciplineCoreCutoverStatus() {
  return useQuery({
    queryKey: getDisciplineCoreCutoverStatusQueryKey(),
    queryFn: async (): Promise<DisciplineCoreCutoverStatus> => {
      const rows = unwrap<DisciplineCoreCutoverStatusRow[]>(
        await supabase.from('v_discipline_core_cutover_status').select('*').limit(1),
      );
      if (rows.length === 0) throw new Error('Discipline Core cut-over 상태를 확인할 수 없습니다.');
      return mapDisciplineCoreCutoverStatus(rows[0]);
    },
  });
}

export function useDisciplineCoreCalcParity() {
  return useQuery({
    queryKey: getDisciplineCoreCalcParityQueryKey(),
    queryFn: async (): Promise<DisciplineCoreCalcParity> => {
      const rows = unwrap<DisciplineCoreCalcParityRow[]>(
        await supabase.from('v_discipline_core_calc_parity').select('*').limit(1),
      );
      if (rows.length === 0) throw new Error('Discipline 계산 parity를 확인할 수 없습니다.');
      return mapDisciplineCoreCalcParity(rows[0]);
    },
  });
}

export function useStudentSummaryCoreParity() {
  return useQuery({
    queryKey: getStudentSummaryCoreParityQueryKey(),
    queryFn: async (): Promise<StudentSummaryCoreParity> => {
      const rows = unwrap<StudentSummaryCoreParityRow[]>(
        await supabase.from('v_student_summary_core_parity').select('*').limit(1),
      );
      if (rows.length === 0) throw new Error('Student summary parity를 확인할 수 없습니다.');
      return mapStudentSummaryCoreParity(rows[0]);
    },
  });
}

export function useDisciplineCoreFkReadiness() {
  return useQuery({
    queryKey: getDisciplineCoreFkReadinessQueryKey(),
    queryFn: async (): Promise<DisciplineCoreFkReadiness> => {
      const rows = unwrap<DisciplineCoreFkReadinessRow[]>(
        await supabase.from('v_discipline_core_fk_readiness').select('*').limit(1),
      );
      if (rows.length === 0) throw new Error('Discipline Core FK 상태를 확인할 수 없습니다.');
      return mapDisciplineCoreFkReadiness(rows[0]);
    },
  });
}

export function useCoreMigrationReadiness() {
  return useQuery({
    queryKey: getCoreMigrationReadinessQueryKey(),
    queryFn: async (): Promise<CoreMigrationReadiness> => {
      const row = unwrap<CoreMigrationReadinessRow>(
        await supabase.from('v_core_migration_readiness').select('*').single(),
      );
      return mapCoreMigrationReadiness(row);
    },
  });
}

export function useCoreStudentReadiness() {
  return useQuery({
    queryKey: getCoreStudentReadinessQueryKey(),
    queryFn: async (): Promise<CoreStudentReadiness[]> => {
      const rows = unwrap<CoreStudentReadinessRow[]>(
        await supabase
          .from('v_core_student_readiness')
          .select('*')
          .order('grade', { ascending: true })
          .order('name', { ascending: true }),
      );
      return rows.map(mapCoreStudentReadiness);
    },
  });
}

export function useDepartmentMeritAdmin() {
  return useQuery({
    queryKey: getDepartmentMeritAdminQueryKey(),
    queryFn: async (): Promise<DepartmentMeritAdmin[]> => {
      const rows = unwrap<DepartmentMeritAdminRow[]>(
        await supabase
          .from('v_department_merit_admin')
          .select('*')
          .order('name', { ascending: true }),
      );
      return rows.map(mapDepartmentMeritAdmin);
    },
  });
}

export function useDepartmentCurrentMembers() {
  return useQuery({
    queryKey: getDepartmentMembersQueryKey(),
    queryFn: async (): Promise<DepartmentCurrentMember[]> => {
      const rows = unwrap<DepartmentCurrentMemberRow[]>(
        await supabase
          .from('v_department_current_members')
          .select('*')
          .order('grade', { ascending: true, nullsFirst: false })
          .order('student_name', { ascending: true }),
      );
      return rows.map(mapDepartmentCurrentMember);
    },
  });
}

export function useCreateDepartmentWithMeritRule() {
  return useMutation({
    mutationFn: async ({
      code,
      name,
      points,
      itemLabel,
      effectiveFrom,
    }: {
      code: string;
      name: string;
      points: number;
      itemLabel: string;
      effectiveFrom: string;
    }) => {
      const { data, error } = await supabase.rpc('create_department_with_merit_rule', {
        p_code: code,
        p_name: name,
        p_points: points,
        p_item_label: itemLabel,
        p_effective_from: effectiveFrom,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
  });
}

export function useSetDepartmentStudentMembership() {
  return useMutation({
    mutationFn: async ({
      departmentId,
      studentId,
      active,
      effectiveOn,
    }: {
      departmentId: string;
      studentId: string;
      active: boolean;
      effectiveOn: string;
    }) => {
      const { data, error } = await supabase.rpc('set_department_student_membership', {
        p_department_id: departmentId,
        p_student_id: studentId,
        p_active: active,
        p_effective_on: effectiveOn,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
  });
}

export function useSetDepartmentActive() {
  return useMutation({
    mutationFn: async ({ departmentId, active }: { departmentId: string; active: boolean }) => {
      const { error } = await supabase.rpc('set_department_active', {
        p_department_id: departmentId,
        p_active: active,
      });
      if (error) throw new Error(error.message);
    },
  });
}

export function useDepartmentMeritStatus() {
  return useQuery({
    queryKey: getDepartmentMeritStatusQueryKey(),
    queryFn: async (): Promise<DepartmentMeritStatus[]> => {
      const rows = unwrap<DepartmentMeritStatusRow[]>(
        await supabase
          .from('v_department_merit_status')
          .select('*')
          .order('department_name', { ascending: true })
          .order('student_name', { ascending: true }),
      );
      return rows.map(mapDepartmentMeritStatus);
    },
  });
}

export function useEnsureWeeklyDepartmentMerits() {
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('ensure_weekly_department_merits');
      if (error) throw new Error(error.message);
      return data as number;
    },
  });
}

export function useWeeklyDisciplineReport(enabled = true) {
  return useQuery({
    queryKey: getWeeklyDisciplineReportQueryKey(),
    enabled,
    refetchInterval: 60_000,
    queryFn: async (): Promise<WeeklyDisciplineReport[]> => {
      const rows = unwrap<WeeklyDisciplineReportRow[]>(
        await supabase
          .from('v_weekly_discipline_report')
          .select('*')
          .order('grade', { ascending: true })
          .order('homeroom', { ascending: true, nullsFirst: false })
          .order('student_name', { ascending: true }),
      );
      return rows.map(mapWeeklyDisciplineReport);
    },
  });
}

export function useCoreSetupStatus() {
  return useQuery({
    queryKey: getCoreSetupStatusQueryKey(),
    queryFn: async (): Promise<CoreSetupStatus | null> => {
      const { data, error } = await supabase
        .from('v_core_setup_status')
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapCoreSetupStatus(data as CoreSetupStatusRow) : null;
    },
  });
}

export function useGrade9Assignments() {
  return useQuery({
    queryKey: getGrade9AssignmentsQueryKey(),
    queryFn: async (): Promise<Grade9Assignment[]> => {
      const rows = unwrap<Grade9AssignmentRow[]>(
        await supabase
          .from('v_grade9_current_assignments')
          .select('*')
          .order('student_name', { ascending: true }),
      );
      return rows.map(mapGrade9Assignment);
    },
  });
}

export function useInitializeCurrentAcademicTerm() {
  return useMutation({
    mutationFn: async ({
      code,
      name,
      startsOn,
      endsOn,
    }: {
      code: string;
      name: string;
      startsOn: string;
      endsOn: string;
    }) => {
      const { data, error } = await supabase.rpc('initialize_current_academic_term', {
        p_code: code,
        p_name: name,
        p_starts_on: startsOn,
        p_ends_on: endsOn,
      });
      if (error) throw new Error(error.message);
      return data as {
        term_id: string;
        classes_created: number;
        enrollments_created: number;
        grade9_pending: number;
      };
    },
  });
}

export function useAssignCurrentGrade9Section() {
  return useMutation({
    mutationFn: async ({ coreStudentId, section }: { coreStudentId: string; section: 'A' | 'B' }) => {
      const { error } = await supabase.rpc('assign_current_grade9_section_core', {
        p_core_student_id: coreStudentId,
        p_section: section,
      });
      if (error) throw new Error(error.message);
    },
  });
}

// ---------------------------------------------------------------------------
// Writes — point records (business rules enforced by the RPCs)
// ---------------------------------------------------------------------------

export function useCreatePointRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ data, requestId }: { data: PointRecordInput; requestId: string }) => {
      const { data: id, error } = await supabase.rpc('create_point_record_once', {
        p_core_student_id: data.coreStudentId,
        p_type: data.type,
        p_item: data.item,
        p_points: data.points,
        p_request_id: requestId,
        p_recorded_at: data.recordedAt,
        p_reflection_submitted: data.reflectionSubmitted ?? false,
      });
      if (error) throw new Error(error.message);
      return id as number;
    },
    onSuccess: () => refreshPointChange(queryClient),
  });
}

// Advisory only. Independent incidents can have identical values. The write RPC
// still checks the roster and the request ID handles retries of one submission.
export async function countMatchingPoints(studentIds: string[], type: PointType, item: string, points: number, day: string) {
  const { count, error } = await supabase.from('point_records').select('id', { head: true, count: 'exact' })
    .eq('recorded_at', day).eq('type', type).eq('points', points).eq('item', item)
    .is('deleted_at', null).is('superseded_by_import_id', null).in('core_student_id', studentIds);
  if (error) throw new Error(error.message);
  return count;
}

export function useCreateGroupPoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      grade: number; homeroom: string | null; studentIds: string[];
      type: PointType; item: string; points: number; recordedAt: string; requestId: string;
    }) => {
      const { data: count, error } = await supabase.rpc('create_group_point_once', {
        p_grade: data.grade,
        p_homeroom: data.homeroom,
        p_student_ids: data.studentIds,
        p_type: data.type,
        p_item: data.item,
        p_points: data.points,
        p_recorded_at: data.recordedAt,
        p_request_id: data.requestId,
      });
      if (error) throw new Error(error.message);
      return count as number;
    },
    onSuccess: () => refreshPointChange(queryClient),
  });
}

export interface PenaltyGroup {
  id: string;
  created_at: string;
  occurred_on: string;
  grade: number | null;
  homeroom: string | null;
  item: string;
  points: number;
  size: number;
  historical?: boolean;
  active_count?: number;
  cancelled_count?: number;
  other_count?: number;
  blocked: string | null;
}

export function usePenaltyGroups(day: string | null, open: boolean) {
  const { admin } = useAuth();
  return useQuery({
    queryKey: ['penalty-groups', admin?.userId, admin?.disciplineScope, day],
    enabled: open && (day === null || !!day) && admin?.role === 'SEONDO',
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_penalty_groups', { p_day: day });
      if (error?.code === 'PGRST202') throw new Error('일괄 취소 기능은 서버 적용 전입니다.');
      if (error || !Array.isArray(data)) throw new Error('단체 벌점 이력을 조회하지 못했습니다.');
      return data as PenaltyGroup[];
    },
  });
}

export function useCancelPenaltyGroup() {
  const client = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (group: PenaltyGroup) => {
      const { data, error } = await supabase.rpc('cancel_penalty_group', { p_group_id: group.id });
      if (error?.code === 'P0001') throw new Error(error.message);
      if (error || (data !== 0 && data !== group.size)) {
        throw new Error('취소 결과를 확인하지 못했습니다. 이력을 새로고침해 확인하세요.');
      }
      return data as number;
    },
    onSettled: () => refreshPointChange(client),
  });
}

// Refresh active observers once. Mark other filters and dates stale for their next visit.
async function refreshPointChange(client: ReturnType<typeof useQueryClient>) {
  const keys = [
    ['penalty-groups'], ['point-records'], ['discipline-history'], ['point-record-archive'],
    getListStudentsQueryKey(), getGetDashboardQueryKey(), getWeeklyDisciplineReportQueryKey(),
    ['seondo-notice'], getListReflectionsQueryKey(), ['seondo-settlement'],
    getDisciplineAuditLogsQueryKey(), ['teacher-point-history'],
  ];
  await Promise.all(keys.map(queryKey => client.invalidateQueries({ queryKey })));
}

export function useUpdatePointRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: PointRecordUpdateInput }) => {
      const { error } = await supabase.rpc('update_point_record', {
        p_id: id,
        p_points: data.points,
        p_item: data.item,
        p_entered_by_name: data.enteredByName,
        p_recorded_at: data.recordedAt,
        p_reflection_submitted: data.reflectionSubmitted ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => refreshPointChange(queryClient),
  });
}

export function useDeletePointRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: number }) => {
      const { error, count } = await supabase.from('point_records')
        .update({ deleted_at: new Date().toISOString() }, { count: 'exact' })
        .eq('id', id).is('deleted_at', null);
      if (error) {
        if (/^(Later cutoff exists|Frozen source changed|Cannot reproduce original allocations|Overallocated merit)/.test(error.message)) {
          throw new Error('마감 당시의 상점 배정을 확인할 수 없어 취소하지 않았습니다. 관리자에게 정정을 요청하세요.');
        }
        throw new Error(error.message);
      }
      if (count !== 1) {
        await refreshPointChange(queryClient);
        throw new Error('취소를 확인하지 못했습니다. 이미 취소된 기록인지 또는 권한이 있는지 확인하세요.');
      }
    },
    onSuccess: () => refreshPointChange(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Writes — reflections
// ---------------------------------------------------------------------------

export function useExtendReflectionToNextDay() {
  return useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason: string }) => {
      const { data, error } = await supabase.rpc('extend_reflection_to_next_day', {
        p_reflection_id: id,
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
  });
}

export function useUpdateReflection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: { submitted: boolean } }) => {
      const { error } = await supabase
        .from('reflection_records')
        .update({ submitted: data.submitted, submitted_at: data.submitted ? new Date().toISOString() : null })
        .eq('id', id)
        .select('id')
        .single();
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['seondo-notice'] }),
        queryClient.invalidateQueries({ queryKey: getListReflectionsQueryKey() }),
      ]);
    },
  });
}

// ---------------------------------------------------------------------------
// Writes — punishments (validation lives in the RPCs)
// ---------------------------------------------------------------------------

export function useCreatePunishment() {
  return useMutation({
    mutationFn: async ({ data }: { data: PunishmentInput }) => {
      const { error } = await supabase.rpc('create_punishment_core', {
        p_core_student_id: data.coreStudentId,
        p_types: data.types,
        p_start_date: data.startDate,
        p_end_date: data.endDate,
        p_entered_by_name: data.enteredByName,
      });
      if (error) throw new Error(error.message);
    },
  });
}

export function useSetPunishmentViolation() {
  return useMutation({
    mutationFn: async ({ id, violated }: { id: number; violated: boolean }) => {
      const { error } = await supabase.rpc('set_punishment_violation', { p_id: id, p_violated: violated });
      if (error) throw new Error(error.message);
    },
  });
}

// ---------------------------------------------------------------------------
// Writes — point items
// ---------------------------------------------------------------------------

function pointItemPayload(data: PointItemInput) {
  return {
    name: data.name,
    type: data.type,
    fixed_points: data.fixedPoints,
    is_fixed: data.isFixed,
    is_active: data.isActive,
  };
}

export function useCreatePointItem() {
  return useMutation({
    mutationFn: async ({ data }: { data: PointItemInput }) => {
      const { error } = await supabase.from('point_items').insert(pointItemPayload(data));
      if (error) throw new Error(error.message);
    },
  });
}

export function useUpdatePointItem() {
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: PointItemInput }) => {
      const { error } = await supabase.from('point_items').update(pointItemPayload(data)).eq('id', id);
      if (error) throw new Error(error.message);
    },
  });
}

export function useDeletePointItem() {
  return useMutation({
    mutationFn: async ({ id }: { id: number }) => {
      // Deactivate instead of delete so existing records keep their context.
      const { error } = await supabase.from('point_items').update({ is_active: false }).eq('id', id);
      if (error) throw new Error(error.message);
    },
  });
}

export function useImportPointItems() {
  return useMutation({
    mutationFn: async ({ data }: { data: { items: PointItemImportRow[]; sourceSheet?: boolean } }) => {
      // CSV import is for penalty items (spec §20): type NEGATIVE, a row with a
      // score becomes a fixed-point item, one without stays manual-entry.
      const rows = data.items.map((item) => ({
        name: item.name,
        type: 'NEGATIVE' as PointType,
        fixed_points: item.fixedPoints,
        is_fixed: item.fixedPoints != null,
        is_active: true,
      }));
      const { error } = data.sourceSheet
        ? await supabase.rpc('sync_penalty_items_from_sheet', { p_items: rows })
        : await supabase.from('point_items').insert(rows);
      if (error) throw new Error(error.message);
    },
  });
}


export function useDisciplineImportStatus() {
  return useQuery({ queryKey: ['discipline-import-status'], queryFn: async () => {
    const { data, error } = await supabase.rpc('get_discipline_import_status');
    if (error) throw new Error(error.message);
    return data as {
      settings: { term_id: string; daily_starts_on: string; activated_at: string | null } | null;
      aliases: { source_name: string; grade: number; section: string; core_student_id: string }[];
      batches: { id: string; source_label: string; created_at: string; source_rows: number; unlinked: number; current_balances: number }[];
      unlinked: { source_name: string; grade: number; section: string; week_start: string; positive_points: number; negative_points: number }[];
    };
  }});
}
