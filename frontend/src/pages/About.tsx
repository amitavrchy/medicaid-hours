import { About } from '../kit/about';
import { APP } from '../types';

export default () => <About app={APP} stack="A React website, a Flutter app for Android and iPhone that works without signal, and a NestJS API on PostgreSQL. All three are tested, and each state's rules live in one file with their sources."
  what={<p>Since May 2026 many adults on Nebraska Medicaid must show 80 hours of work, school or volunteering, or qualify in another way. People lose coverage over missing papers more often than over missing hours. This app keeps the hours and proof together for the member, and shows a clinic who is running out of time.</p>}
  real={['The rules check, with every way a month can count', 'Reading hours from a payslip photo and explaining a photographed state letter', 'A PDF packet to hand to the state', 'Screens in English and Spanish, and an access log for staff']}
  simulated={['Text messages. The sign-in code is shown on the screen, not sent', 'Payments by organizations. No money moves', 'The members and clinics in the demo accounts', 'Sending to the state. The app never does this by itself']}
  kept={['Phone numbers and uploaded files are encrypted', 'Exemptions are asked by category only, never by diagnosis', 'It has had no HIPAA review, so it must not hold real member data', 'There is no advertising and no tracking']} />;
