import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { EXEMPTIONS } from '../rules/states';

const D = /^\d{4}-\d{2}-\d{2}$/, M = { message: 'Use the date format YYYY-MM-DD' };
export const toE164 = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === '1' ? `+${d}` : String(v); };
const Phone = () => (t: object, k: string) => { Transform(({ value }) => toE164(value))(t, k); Matches(/^\+1[2-9]\d{9}$/, { message: 'Enter a 10-digit US phone number' })(t, k); };
export class OtpRequestDto { @Phone() phone: string; }
export class OtpVerifyDto { @Phone() phone: string; @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code' }) code: string; }
export class MemberDto {
  @IsString() @Length(1, 80) displayName: string;
  @Phone() phone: string;
  @IsOptional() @IsIn(['en', 'es']) language?: string;
  @IsOptional() @IsBoolean() smsConsent?: boolean;
  @Matches(D, M) periodStart: string;
  @Matches(D, M) renewalDue: string;
  @IsOptional() @IsBoolean() seasonalWorker?: boolean;
}
export class MemberPatchDto {
  @IsOptional() @IsString() @Length(1, 80) displayName?: string;
  @IsOptional() @IsIn(['en', 'es']) language?: string;
  @IsOptional() @IsBoolean() smsConsent?: boolean;
  @IsOptional() @Matches(D, M) periodStart?: string;
  @IsOptional() @Matches(D, M) renewalDue?: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @Matches(D, M) noticeDate?: string | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @Matches(D, M) noticeDueOn?: string | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @Matches(D, M) noticeReceivedOn?: string | null;
  @IsOptional() @IsBoolean() seasonalWorker?: boolean;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsUUID() assignedToId?: string | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsIn(['kept_coverage', 'lost_coverage', 'moved', 'other']) outcome?: string | null;
}
/** Members may change their own preferences and letter dates, not staff fields. */
export class MyPatchDto {
  @IsOptional() @IsIn(['en', 'es']) language?: string;
  @IsOptional() @IsBoolean() smsConsent?: boolean;
  @IsOptional() @Matches(D, M) renewalDue?: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @Matches(D, M) noticeDate?: string | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @Matches(D, M) noticeDueOn?: string | null;
  @IsOptional() @IsBoolean() seasonalWorker?: boolean;
}
export class ActivityDto {
  @IsIn(['work', 'community_service', 'work_program', 'education', 'income']) kind: string;
  @Matches(D, M) date: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.25) @Max(300) hours?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100_000) income?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0.5) @Max(30) creditHours?: number;
  @IsOptional() @IsBoolean() halfTime?: boolean;
  @IsOptional() @IsString() @MaxLength(120) place?: string;
  /** Made on the phone so an offline retry never counts hours twice. */
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsUUID() documentId?: string;
}
export class ExemptionDto {
  @IsIn(EXEMPTIONS.map((e) => e.code)) code: string;
  @Matches(D, M) startsOn: string;
  @IsOptional() @Matches(D, M) endsOn?: string;
}
export class ExemptionStatusDto { @IsIn(['claimed', 'confirmed', 'rejected']) status: string; }
export class ReviewDto { @IsIn(['accepted', 'rejected']) status: 'accepted' | 'rejected'; @IsOptional() @IsString() @MaxLength(300) note?: string; }
export class PacketDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @Matches(/^\d{4}-\d{2}$/, { each: true }) months: string[]; }
export class SubmissionDto {
  @IsIn(['submitted', 'accepted', 'rejected']) status: 'submitted' | 'accepted' | 'rejected';
  @IsOptional() @IsIn(['online', 'phone', 'mail', 'in_person']) method?: string;
  @IsOptional() @Matches(D, M) submittedOn?: string;
  @IsOptional() @IsString() @MaxLength(100) confirmation?: string;
}
export class NoteDto { @IsString() @Length(1, 2000) body: string; }
export class LetterDto { @IsString() @Length(10, 20_000) text: string; }
export class BulkRemindDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('4', { each: true }) memberIds: string[]; }
export class DocumentMetaDto {
  @IsIn(['payslip', 'employer_letter', 'school_record', 'volunteer_record', 'exemption_form', 'state_letter', 'other']) kind: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}$/) month?: string;
}
export class ListQueryDto {
  @IsOptional() @IsString() @MaxLength(80) search?: string;
  @IsOptional() @IsIn(['met', 'on_track', 'at_risk', 'urgent', 'overdue']) status?: string;
  @IsOptional() @IsIn(['true', 'false']) mine?: string;
  @IsOptional() @Type(() => Number) @Min(1) page?: number;
}
