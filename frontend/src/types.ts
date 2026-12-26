export const APP = '80 Hours';
export type Kind = 'work' | 'community_service' | 'work_program' | 'education' | 'income';
export type StatusCode = 'met' | 'on_track' | 'at_risk' | 'urgent' | 'overdue';
export type RouteCode = 'exempt' | 'half_time_school' | 'hours' | 'income' | 'seasonal_income';
export interface Month { month: string; met: boolean; route: RouteCode | null; hours: number; hoursBy: Record<Exclude<Kind, 'income'>, number>; incomeCents: number; halfTimeSchool: boolean; hoursNeeded: number; incomeNeededCents: number }
export interface Card { id: string; displayName: string; language: 'en' | 'es'; assignedToId: string | null; status: StatusCode; reasons: string[]; met: boolean; deadline: string; daysLeft: number; noticeOpen: boolean; hours: number; hoursNeeded: number; incomeCents: number; pendingDocuments: number; smsActive: boolean; outcome: string | null }
export interface Activity { id: string; kind: Kind; date: string; hours: number | null; incomeCents: number | null; creditHours: number | null; halfTime: boolean | null; place: string | null; documentId: string | null }
export interface Exemption { id: string; code: string; startsOn: string; endsOn: string | null; status: 'claimed' | 'confirmed' | 'rejected' }
export interface Member extends Card {
  phoneLast4: string; periodStart: string; renewalDue: string; noticeDate: string | null; noticeReceivedOn: string | null; noticeDueOn: string | null; seasonalWorker: boolean; requiredHours: number; requiredIncomeCents: number; submit: { label: string; value: string }[]; activities: Activity[]; exemptions: Exemption[];
  evaluation: { months: Month[]; current: Month; qualifyingMonths: string[]; requiredMonths: number; notice: { printed: boolean; received: string; presumed: boolean; respondBy: string; coverageCouldEndBy: string } | null; plan: { hoursNeeded: number; incomeNeededCents: number; daysLeftInMonth: number; hoursPerDay: number; achievable: boolean } };
}
export interface Letter { kind: 'compliance_notice' | 'termination' | 'renewal' | 'unknown'; en: string; es: string; noticeDate: string | null; printedDeadline: string | null; deadline: { respondBy: string } | null }
export interface Payslip { hours: number | null; income: number | null; periodStart: string | null; periodEnd: string | null }
export interface Doc { id: string; memberId: string; kind: string; month: string | null; status: 'pending' | 'accepted' | 'rejected'; reviewNote: string | null; ocrStatus: 'pending' | 'done' | 'failed' | 'manual'; createdAt: string; extracted: Payslip | Letter | null; url?: string; member?: { id: string; displayName: string } }
export interface Packet { id: string; months: string[]; status: 'prepared' | 'submitted' | 'accepted' | 'rejected'; method: string | null; submittedOn: string | null; confirmation: string | null; createdAt: string; url: string }
export interface Rules { exemptions: { code: string; en: string; es: string; sensitive?: boolean; hardship?: boolean }[] }
