import 'lang.dart';

const kinds = ['work', 'community_service', 'work_program', 'education', 'income'];
String kindLabel(Tr t, String k) => switch (k) { 'work' => t('Work', 'Trabajo'), 'community_service' => t('Volunteering', 'Voluntariado'), 'work_program' => t('Job training program', 'Programa de capacitación'), 'education' => t('School', 'Escuela'), 'income' => t('Income only', 'Solo ingreso'), _ => k };
String routeLabel(Tr t, String? k) => switch (k) { 'exempt' => t('exempt', 'exento'), 'half_time_school' => t('half-time school', 'escuela de medio tiempo'), 'hours' => t('80 hours', '80 horas'), 'income' => t('income', 'ingreso'), 'seasonal_income' => t('seasonal income', 'ingreso de temporada'), _ => '' };
const papers = ['payslip', 'employer_letter', 'school_record', 'volunteer_record', 'exemption_form', 'other'];
String paperLabel(Tr t, String k) => switch (k) { 'payslip' => t('Payslip', 'Talón de pago'), 'employer_letter' => t('Letter from an employer', 'Carta del empleador'), 'school_record' => t('School record', 'Constancia escolar'), 'volunteer_record' => t('Volunteer record', 'Constancia de voluntariado'), 'exemption_form' => t('Exemption form', 'Formulario de exención'), 'state_letter' => t('Letter from the state', 'Carta del estado'), _ => t('Something else', 'Otro documento') };
