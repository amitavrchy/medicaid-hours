import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:medicaid_hours/app.dart';
import 'package:medicaid_hours/data.dart';
import 'package:medicaid_hours/kit/api.dart';
import 'package:medicaid_hours/kit/files.dart';
import 'package:medicaid_hours/kit/session.dart';
import 'package:medicaid_hours/kit/ui.dart';
import 'package:medicaid_hours/lang.dart';
import 'package:medicaid_hours/reminders.dart';

import 'fake.dart';

String inDays(int n) => isoDay(DateTime.parse('${today()}T12:00:00Z').add(Duration(days: n)));
Map<String, Object?> month(String m, {num hours = 20, bool met = false}) => {'month': m, 'met': met, 'route': met ? 'hours' : null, 'hours': hours, 'hoursBy': {'work': hours}, 'incomeCents': 0, 'hoursNeeded': 80 - hours, 'incomeNeededCents': 58000};
Map<String, Object?> member({num hours = 20, List<Object?> activities = const [], List<Object?> exemptions = const [], bool met = false, bool letter = true, String lang = 'en'}) {
  final now = today().substring(0, 7);
  return {'id': 'm1', 'displayName': 'Rosa T.', 'language': lang, 'status': 'urgent', 'reasons': [if (letter) 'state_notice_open'], 'met': met, 'deadline': inDays(24), 'renewalDue': inDays(170), 'noticeDate': null, 'noticeDueOn': null, 'seasonalWorker': false, 'smsActive': true, 'requiredHours': 80, 'requiredIncomeCents': 58000, 'submit': [{'label': 'Phone', 'value': '855-632-7633'}], 'activities': activities, 'exemptions': exemptions,
    'evaluation': {'months': [month(now, hours: hours, met: met)], 'current': month(now, hours: hours, met: met), 'qualifyingMonths': [if (met) now], 'notice': letter ? {'printed': true, 'presumed': true, 'respondBy': inDays(24)} : null, 'plan': {'daysLeftInMonth': 6, 'hoursPerDay': 10, 'achievable': false}}};
}

class FakeNotices implements LocalNotices {
  bool ok = true;
  List<Alarm> set = [];
  @override
  Future<bool> allow() async => ok;
  @override
  Future<void> replaceAll(List<Alarm> alarms) async => set = alarms;
}

final savedUser = jsonEncode({'id': 'u1', 'name': 'Rosa T.', 'role': 'MEMBER'});
MemoryVault signedIn([Map<String, String> more = const {}]) => MemoryVault({Api.refreshKey: 'refresh0', 'user': savedUser, ...more});
Map<String, Object> base([Map<String, Object> more = const {}]) => {'POST /v1/auth/refresh': session(person('MEMBER')), 'GET /v1/members/me': member(), 'GET /v1/members/me/documents': <Object>[], 'GET /v1/members/me/submissions': <Object>[], ...more};
Future<FakeServer> start(WidgetTester t, Map<String, Object> routes, {MemoryVault? vault, String? photo, FakeNotices? notices, List<String>? shared}) async {
  tallPhone(t);
  final s = FakeServer(routes);
  await t.pumpWidget(ProviderScope(key: UniqueKey(), retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api('http://api.test', vault ?? signedIn(), client: s.client, wait: Duration.zero)), takePhotoProvider.overrideWithValue((_) async => photo), sharePdfProvider.overrideWithValue((_, url, _) async => shared?.add(url)), notificationsProvider.overrideWithValue(notices ?? FakeNotices())], child: const HoursApp()));
  await t.pumpAndSettle();
  return s;
}

void main() {
  testWidgets('signs in with a code from a text message', (t) async {
    final v = MemoryVault();
    final s = await start(t, base({'POST /v1/otp/request': {'sent': true, 'devCode': '123456'}, 'POST /v1/otp/verify': session(person('MEMBER'))}), vault: v);
    await t.enterText(find.byType(TextField), '402');
    await t.tap(find.text('Text me a code'));
    await t.pumpAndSettle();
    expect(find.text('Enter your 10-digit phone number'), findsOneWidget);
    await t.enterText(find.byType(TextField), '402 555 0100');
    await t.tap(find.text('Text me a code'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField), '123456');
    await t.tap(find.text('Sign in'));
    await t.pumpAndSettle();
    expect(find.text('Hi, Rosa T.'), findsOneWidget);
    expect(s.to('POST /v1/otp/verify').single.body, {'phone': '402 555 0100', 'code': '123456'});
    expect(v.data[Api.refreshKey], 'refresh1');
  });
  testWidgets('puts the date to answer the state first', (t) async {
    await start(t, base());
    expect(find.textContaining('Answer the state by'), findsOneWidget);
    expect(find.textContaining('24 days left'), findsOneWidget);
    expect(find.textContaining('date printed on your letter'), findsOneWidget);
    expect(find.textContaining('not enough time for the full hours'), findsOneWidget);
  });
  testWidgets('keeps hours typed without signal, across a restart, and sends them once', (t) async {
    var up = true;
    Object answer(Object a) => up ? a : throw NoSignal();
    final routes = base({'POST /v1/auth/refresh': (Call _) => answer(session(person('MEMBER'))), 'GET /v1/members/me': (Call _) => answer(member()), 'POST /v1/members/me/activities': (Call _) => answer(member(hours: 27.5))});
    final v = signedIn();
    await start(t, routes, vault: v);
    up = false;
    await t.tap(find.text('Add hours'));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'Hours'), '7.5');
    await t.tap(find.text('Save'));
    await t.pumpAndSettle();
    expect(find.textContaining('1 entry is saved on this phone'), findsOneWidget);
    // The app is closed and opened again, still without signal.
    await start(t, routes, vault: v);
    expect(find.textContaining('No connection. This is what we saved on'), findsOneWidget);
    expect(find.textContaining('20 of 80 hours', findRichText: true), findsOneWidget);
    up = true;
    final s = await start(t, routes, vault: v);
    await t.pumpAndSettle();
    expect(find.textContaining('saved on this phone'), findsNothing);
    expect(find.textContaining('27.5 of 80 hours', findRichText: true), findsOneWidget);
    final sent = s.to('POST /v1/members/me/activities');
    expect(sent, hasLength(1));
    expect(sent.single.body, containsPair('clientId', matches(RegExp(r'^[0-9a-f-]{36}$'))));
    expect(v.data.keys.where((k) => k.startsWith('outbox')), isEmpty);
  });
  testWidgets('shows an entry the server refused instead of losing it', (t) async {
    final v = signedIn({'outbox_u1': jsonEncode([{'body': {'kind': 'work', 'date': '2026-12-20', 'hours': 9, 'clientId': 'c1'}, 'problem': null}])});
    await start(t, base({'POST /v1/members/me/activities': const Reply(400, {'error': {'code': 'x', 'message': 'That would be more than 24 hours on one day'}})}), vault: v);
    await t.tap(find.text('Look at it'));
    await t.pumpAndSettle();
    expect(find.text('That would be more than 24 hours on one day'), findsOneWidget);
    await t.tap(find.text('Remove'));
    await t.pumpAndSettle();
    expect(v.data.containsKey('outbox_u1'), isFalse);
  });
  testWidgets('never shows one member the hours saved for another', (t) async {
    final v = signedIn({'member_u2': jsonEncode({'at': '2026-12-20T00:00:00Z', 'member': member()..['displayName'] = 'Dev S.'})});
    await start(t, base({'POST /v1/auth/refresh': (Call _) => throw NoSignal(), 'GET /v1/members/me': (Call _) => throw NoSignal()}), vault: v);
    expect(find.textContaining('Dev S.'), findsNothing);
    expect(find.text('Try again'), findsOneWidget);
  });
  testWidgets('switches to Spanish, server messages included, and remembers it', (t) async {
    final v = signedIn();
    await start(t, base({'PATCH /v1/members/me': member(lang: 'es'), 'POST /v1/members/me/activities': const Reply(400, {'error': {'code': 'x', 'message': 'You can only log days that have happened'}})}), vault: v);
    await t.tap(find.text('Settings'));
    await t.pumpAndSettle();
    await t.tap(find.text('Español'));
    await t.pumpAndSettle();
    expect(find.text('Ajustes'), findsOneWidget);
    expect(v.data['lang'], 'es');
    await t.tap(find.byType(BackButton));
    await t.pumpAndSettle();
    expect(find.text('Hola, Rosa T.'), findsOneWidget);
    expect(find.textContaining(' de 20'), findsWidgets);
    await t.tap(find.text('Agregar horas'));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'Horas'), '5');
    await t.tap(find.text('Guardar'));
    await t.pumpAndSettle();
    expect(find.text('Solo puede anotar días que ya pasaron'), findsOneWidget);
  });
  testWidgets('reads a payslip photo and fills in the hours to check', (t) async {
    final slip = {'id': 'd1', 'kind': 'payslip', 'ocrStatus': 'done', 'status': 'pending', 'month': null, 'reviewNote': null, 'createdAt': '2026-12-20T10:00:00Z', 'extracted': {'hours': 38.5, 'income': 577.5, 'periodStart': '2026-11-24', 'periodEnd': '2026-12-07'}};
    final s = await start(t, base({'POST /v1/members/me/documents': slip, 'GET /v1/members/me/documents': [slip], 'POST /v1/members/me/activities': member(hours: 58.5)}), photo: 'test/fake.dart');
    await t.tap(find.text('Add a payslip or paper'));
    await t.pumpAndSettle();
    await t.tap(find.text('Take a photo'));
    // Reading the picture from disk needs real time.
    for (var i = 0; i < 10; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await t.pump();
    }
    await t.pumpAndSettle();
    expect(find.textContaining('covers two months'), findsOneWidget);
    expect(find.widgetWithText(TextField, '38.5'), findsOneWidget);
    await t.tap(find.text('Save'));
    await t.pumpAndSettle();
    expect(s.to('POST /v1/members/me/activities').single.body, allOf(containsPair('documentId', 'd1'), containsPair('income', 577.5), containsPair('date', '2026-12-07')));
  });
  testWidgets('a new PDF says it is not sent yet, and opening it asks for a fresh link', (t) async {
    final shared = <String>[];
    await start(t, base({'GET /v1/members/me/submissions': [{'id': 's1', 'months': ['2026-12'], 'status': 'prepared', 'submittedOn': null, 'confirmation': null, 'url': 'http://files/1'}]}), shared: shared);
    await t.tap(find.text('Send my proof'));
    await t.pumpAndSettle();
    expect(find.text('Not sent yet'), findsOneWidget);
    await t.tap(find.text('Open PDF'));
    await t.pumpAndSettle();
    expect(shared, ['http://files/1']);
  });
  testWidgets('reminders need permission, and stop when switched off', (t) async {
    final n = FakeNotices()..ok = false;
    await start(t, base(), notices: n);
    await t.tap(find.text('Settings'));
    await t.pumpAndSettle();
    await t.tap(find.text('Reminders on this phone'));
    await t.pumpAndSettle();
    expect(find.textContaining('Allow notifications'), findsOneWidget);
    expect(n.set, isEmpty);
    n.ok = true;
    await t.tap(find.text('Reminders on this phone'));
    await t.pumpAndSettle();
    expect(n.set, isNotEmpty);
    await t.tap(find.text('Reminders on this phone'));
    await t.pumpAndSettle();
    expect(n.set, isEmpty);
  });
  test('reminders come before the deadline and say nothing about health coverage', () {
    final m = Member(member().map((k, v) => MapEntry(k, v))), now = DateTime.now(), list = alarmsFor(m, const Tr('en'), now);
    expect(list.where((a) => a.body.contains('due')).map((a) => DateTime.parse(m.deadline).difference(DateTime(a.at.year, a.at.month, a.at.day)).inHours ~/ 24), [14, 7, 3, 1, 0]);
    expect(list.where((a) => a.body.contains('week')), hasLength(8));
    expect(list.every((a) => a.at.isAfter(now) && a.at.hour >= 9 && a.at.hour <= 18), isTrue);
    expect(list.map((a) => a.body).join(), isNot(contains('Medicaid')));
    expect(alarmsFor(Member(member(met: true, letter: false)), const Tr('en'), now).where((a) => a.body.contains('due')), isEmpty);
  });
  testWidgets('works at twice the text size in Spanish', (t) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await start(t, base(), vault: signedIn({'lang': 'es'}));
    expect(find.text('Hola, Rosa T.'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
