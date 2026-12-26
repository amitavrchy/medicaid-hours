import 'package:medicaid_hours/app.dart' show look;
import 'package:medicaid_hours/kit/api.dart';
import 'package:medicaid_hours/kit/demo.dart';
import 'package:medicaid_hours/kit/session.dart';
import 'package:medicaid_hours/kit/ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake.dart';

Future<ProviderContainer> show(WidgetTester t, FakeServer s) async {
  await t.pumpWidget(ProviderScope(overrides: [apiProvider.overrideWithValue(Api('http://api.test', MemoryVault(), client: s.client, wait: Duration.zero))], child: MaterialApp(theme: themeFor(look, 'Roboto'), home: const Scaffold(body: DemoDoors(['ROLE'])))));
  await t.pumpAndSettle();
  return ProviderScope.containerOf(t.element(find.byType(DemoDoors)));
}

void main() {
  testWidgets('opens a made-up account, and only for roles this app has', (t) async {
    final s = FakeServer({
      'GET /v1/demo': {'on': true, 'accounts': [{'role': 'ROLE', 'label': 'A tester', 'about': ''}, {'role': 'OTHER', 'label': 'Someone else', 'about': ''}]},
      'POST /v1/demo': session(person('ROLE')),
    });
    final c = await show(t, s);
    expect(find.textContaining('someone else'), findsNothing);
    await t.tap(find.text('Open as a tester'));
    await t.pumpAndSettle();
    expect(s.to('POST /v1/demo').single.body, {'role': 'ROLE'});
    expect(c.read(sessionProvider), isA<SignedIn>());
  });
  testWidgets('stays hidden when the server has no demo', (t) async {
    await show(t, FakeServer({'GET /v1/demo': {'on': false, 'accounts': <Object>[]}}));
    expect(find.textContaining('demo'), findsNothing);
    await show(t, FakeServer({}));
    expect(find.byType(WorkButton), findsNothing);
  });
}
