import { lazy, ReactNode, Suspense } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { English, LangProvider, useLang } from './i18n';
import { Billing, TestPayment } from './kit/billing';
import { AuthProvider, RequireAuth, useAuth } from './kit/auth';
import { DemoProvider } from './kit/demo';
import { Forgot, Login, PasswordForm, Register, Reset, Team } from './kit/pages';
import { Button, Empty, Loading, ToastProvider } from './kit/ui';
import Welcome from './pages/Welcome';
import { useIdleSignOut } from './shared/idle';
import { APP } from './types';

const About = lazy(() => import('./pages/About'));
const MemberArea = lazy(() => import('./pages/member/MemberArea'));
const Members = lazy(() => import('./pages/Members')), MemberRecord = lazy(() => import('./pages/MemberRecord')), Review = lazy(() => import('./pages/Review')), Reports = lazy(() => import('./pages/Reports')), Audit = lazy(() => import('./pages/Audit'));
const Wait = () => <div className="page-wait"><Loading /></div>;

/** Reads the language, so the demo line changes with it. */
const Demo = ({ children }: { children: ReactNode }) => { useLang(); return <DemoProvider>{children}</DemoProvider>; };

function MemberShell() {
  const { user, signOut } = useAuth(), { t, lang, setLang } = useLang();
  return <div className="member"><a className="skip" href="#main">{t('Skip to content', 'Ir al contenido')}</a><header className="top"><div className="top-in" style={{ maxWidth: user ? undefined : '66rem' }}><Link className="brand" to={user ? '/me' : '/'}><img src="/icon.svg" alt="" />{APP}</Link>
    <Button kind="quiet" lang={lang === 'en' ? 'es' : 'en'} onClick={() => setLang(lang === 'en' ? 'es' : 'en')}>{lang === 'en' ? 'Español' : 'English'}</Button>{user && <Button kind="quiet" onClick={() => void signOut()}>{t('Sign out', 'Salir')}</Button>}</div></header>
    <Suspense fallback={<Wait />}><Outlet /></Suspense>
    <footer className="foot"><div style={{ maxWidth: user ? undefined : '66rem' }}><p>{t('This is not a government website. The state decides whether your hours count.', 'Este no es un sitio del gobierno. El estado decide si sus horas cuentan.')}</p>{!user && <p><Link to="/login">{t('Staff sign in', 'Acceso para el personal')}</Link></p>}<p><Link to="/about">{t('About this project', 'Sobre este proyecto')}</Link></p></div></footer></div>;
}
function StaffShell() {
  const { user, signOut } = useAuth(), admin = user?.role === 'ORG_ADMIN', staff = admin || user?.role === 'STAFF';
  useIdleSignOut(!!user, signOut);
  const links = staff ? [['/members', 'Members'], ['/review', 'Papers to check'], ...(admin ? [['/reports', 'Results'], ['/team', 'Team'], ['/billing', 'Billing'], ['/audit', 'Access log']] : []), ['/account', 'Account']] : user ? [['/account', 'Account']] : [];
  return <English><div className="staff"><a className="skip" href="#main">Skip to content</a><header className="top"><div className="top-in"><Link className="brand" to={user ? '/home' : '/'}><img src="/icon.svg" alt="" /><span>{APP}{user?.org && <><br /><small>{user.org.name}</small></>}</span></Link><nav aria-label="Main">{links.map(([to, l]) => <NavLink key={to} to={to}>{l}</NavLink>)}</nav>{user && <Button kind="quiet" onClick={() => void signOut()}>Sign out</Button>}</div></header>
    <Suspense fallback={<Wait />}><Outlet /></Suspense></div></English>;
}
function Home() { const { user } = useAuth(); return <Navigate to={user?.role === 'MEMBER' ? '/me' : user?.role === 'SYSTEM_ADMIN' ? '/account' : '/members'} replace />; }
function Account() { const { user } = useAuth(); return <><header className="stack"><h1>Account</h1><p>Signed in as {user!.email}</p>{user!.role === 'SYSTEM_ADMIN' && <p>Platform admins cannot open member records. Ask an organization admin for access to theirs.</p>}</header><PasswordForm /></>; }
const Pad = () => <main className="page" id="main"><Outlet /></main>;

export default function App() {
  return <ToastProvider><LangProvider><AuthProvider><Demo><Routes>
    <Route element={<MemberShell />}><Route index element={<Welcome />} /><Route element={<RequireAuth roles={['MEMBER']} home="/home" login="/" />}><Route path="me/*" element={<MemberArea />} /></Route></Route>
    <Route element={<StaffShell />}>
      <Route path="about" element={<About />} />
      <Route path="login" element={<Login app={APP} more={<><p>Is your organization new here? <Link to="/register">Set it up</Link></p><p>Looking for your own hours? <Link to="/">Sign in with your phone</Link></p></>} />} />
      <Route path="register" element={<Register app={APP} title="Set up your organization" roles={[{ role: 'ORG_ADMIN', label: 'An organization', org: 'Organization name' }]} />} />
      <Route path="forgot" element={<Forgot app={APP} />} /><Route path="reset" element={<Reset app={APP} />} />
      <Route element={<Pad />}><Route element={<RequireAuth />}><Route path="home" element={<Home />} /><Route path="account" element={<Account />} /></Route>
        <Route element={<RequireAuth roles={['STAFF', 'ORG_ADMIN']} home="/home" />}><Route path="members" element={<Members />} /><Route path="members/:id" element={<MemberRecord />} /><Route path="review" element={<Review />} /></Route>
        <Route element={<RequireAuth roles={['ORG_ADMIN']} home="/home" />}><Route path="reports" element={<Reports />} /><Route path="team" element={<Team app={APP} roles={[['STAFF', 'Staff'], ['ORG_ADMIN', 'Admin']]} />} /><Route path="audit" element={<Audit />} /><Route path="billing" element={<Billing app={APP} />} /><Route path="billing/test/:id" element={<TestPayment app={APP} />} /></Route>
        <Route path="*" element={<Empty title="This page does not exist" action={<Link className="btn" to="/">Go to the start page</Link>} />} /></Route></Route>
  </Routes></Demo></AuthProvider></LangProvider></ToastProvider>;
}
