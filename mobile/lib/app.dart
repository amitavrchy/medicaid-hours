import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'data.dart';
import 'kit/session.dart';
import 'kit/ui.dart';
import 'lang.dart';
import 'screens/add.dart';
import 'screens/exempt.dart';
import 'screens/home.dart';
import 'screens/letter.dart';
import 'screens/papers.dart';
import 'screens/send.dart';
import 'screens/settings.dart';
import 'screens/welcome.dart';

const look = Look(ink: Color(0xFF14284B), muted: Color(0xFF4E5F80), ground: Colors.white, surface: Colors.white, line: Color(0xFFD3DEEC), lineStrong: Color(0xFF8292B0), action: Color(0xFF1B4FD1), onAction: Colors.white, link: Color(0xFF1B4FD1), bar: Color(0xFF14284B), good: Color(0xFF1A7A4C), goodSoft: Color(0xFFE2F4EA), warn: Color(0xFF8A4B00), warnSoft: Color(0xFFFFF3D9), bad: Color(0xFFB3261E), badSoft: Color(0xFFFDEAE8), info: Color(0xFF1B4FD1), infoSoft: Color(0xFFE3EFFB), radius: 12);
const sun = Color(0xFFFFB81C), sky = Color(0xFFE3EFFB);

final routerProvider = Provider<GoRouter>((ref) {
  final changed = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => changed.value++);
  final r = GoRouter(
    initialLocation: '/',
    refreshListenable: changed,
    redirect: (_, s) => ref.read(sessionProvider) is SignedIn || s.matchedLocation == '/' ? null : '/',
    routes: [
      GoRoute(path: '/', builder: (_, _) => const _Door(), routes: [
        GoRoute(path: 'add', builder: (_, s) => AddPage(from: s.extra as Map<String, dynamic>?)),
        GoRoute(path: 'papers', builder: (_, _) => const PapersPage()),
        GoRoute(path: 'log', builder: (_, _) => const LogPage()),
        GoRoute(path: 'letter', builder: (_, _) => const LetterPage()),
        GoRoute(path: 'exempt', builder: (_, _) => const ExemptPage()),
        GoRoute(path: 'send', builder: (_, _) => const SendPage()),
        GoRoute(path: 'settings', builder: (_, _) => const SettingsPage()),
      ]),
    ],
  );
  ref.onDispose(() {
    r.dispose();
    changed.dispose();
  });
  return r;
});

class _Door extends ConsumerWidget {
  const _Door();
  @override
  Widget build(BuildContext context, WidgetRef ref) => switch (ref.watch(sessionProvider)) { Starting() => const Scaffold(), SignedOut() => const WelcomePage(), SignedIn(:final user) => user.role == 'MEMBER' ? const HomePage() : const _StaffPage() };
}

class _StaffPage extends ConsumerWidget {
  const _StaffPage();
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(body: SafeArea(child: PageBody(children: [const Text('This app is for members. Staff work on the website.'), WorkButton('Sign out', onPressed: ref.read(sessionProvider.notifier).signOut)])));
}

class HoursApp extends ConsumerStatefulWidget {
  const HoursApp({super.key});
  @override
  ConsumerState<HoursApp> createState() => _HoursAppState();
}

class _HoursAppState extends ConsumerState<HoursApp> {
  // Coming back to the app is the moment signal most often returns.
  late final _life = AppLifecycleListener(onResume: () {
    if (ref.read(sessionProvider) is SignedIn) ref.read(memberProvider.notifier).reload().ignore();
  });
  @override
  void initState() {
    super.initState();
    _life;
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider);
    return MaterialApp.router(title: '80 Hours', debugShowCheckedModeBanner: false, theme: themeFor(look, 'Atkinson', size: 17), locale: Locale(t.lang), supportedLocales: const [Locale('en'), Locale('es')], localizationsDelegates: GlobalMaterialLocalizations.delegates, routerConfig: ref.watch(routerProvider));
  }
}
