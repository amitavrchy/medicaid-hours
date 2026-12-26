// Runs the real app on a phone or emulator against a local API with demo data:
//   flutter test integration_test --dart-define=SLIP_URL=http://10.0.2.2:8099/slip.png
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:medicaid_hours/app.dart';
import 'package:medicaid_hours/kit/api.dart';
import 'package:medicaid_hours/kit/files.dart';
import 'package:medicaid_hours/kit/session.dart';
import 'package:medicaid_hours/reminders.dart';

const _slip = String.fromEnvironment('SLIP_URL');

/// The real plugin, minus the permission dialog that a test cannot press.
class _Allowed extends PhoneNotifications {
  @override
  Future<bool> allow() async => true;
}

/// The real API, with a switch for the signal.
class _Api extends Api {
  _Api(super.base, super.vault);
  bool signal = true;
  @override
  Future<dynamic> post(String path, [Object? body, Duration? limit]) => signal ? super.post(path, body, limit) : throw ApiError(0, 'Cannot reach the server. Check your connection and try again.');
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('member signs in, logs hours without signal, reads a payslip and makes a PDF', (t) async {
    Future<void> until(Finder f, {int seconds = 20}) async {
      for (var i = 0; i < seconds * 5 && f.evaluate().isEmpty; i++) {
        await t.pump(const Duration(milliseconds: 200));
      }
      if (f.evaluate().isEmpty) debugPrint('ON SCREEN ${[for (final w in t.widgetList<Text>(find.byType(Text))) w.data ?? w.textSpan?.toPlainText()].join(' | ')}');
      expect(f, findsWidgets);
    }

    Future<void> shot(String name) async {
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 600));
      debugPrint('SHOT $name');
      await Future<void>.delayed(const Duration(milliseconds: 1500));
    }

    Future<void> press(Finder f) async {
      // A focused text box pulls the page back to itself.
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 300));
      if (f.evaluate().isEmpty) await t.scrollUntilVisible(f, 250, scrollable: find.byType(Scrollable).first);
      await t.ensureVisible(f);
      await t.pump(const Duration(milliseconds: 400));
      await t.tap(f);
      await t.pump(const Duration(milliseconds: 600));
    }

    /// The start page keeps its place, so go back up to what is new.
    Future<void> top() async {
      await t.pump(const Duration(milliseconds: 600));
      for (var i = 0; i < 4; i++) {
        await t.fling(find.byType(ListView).last, const Offset(0, 600), 3000);
        await t.pump(const Duration(milliseconds: 500));
      }
    }

    final file = File('${Directory.systemTemp.path}/slip.png'), shared = <String>[];
    if (_slip.isNotEmpty) await (await (await HttpClient().getUrl(Uri.parse(_slip))).close()).pipe(file.openWrite());
    final api = _Api(defaultApiUrl(3002), MemoryVault({'lang': 'en'}));
    await t.pumpWidget(ProviderScope(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(api), notificationsProvider.overrideWithValue(_Allowed()), takePhotoProvider.overrideWithValue((_) async => _slip.isEmpty ? null : file.path), sharePdfProvider.overrideWithValue((api, url, name) async {
      final f = await api.download(url, File('${Directory.systemTemp.path}/$name'));
      shared.add(String.fromCharCodes((await f.readAsBytes()).take(5)));
    })], child: const HoursApp()));
    await until(find.text('Text me a code'));
    await shot('welcome');
    await t.enterText(find.byType(TextField), '402-555-0100');
    await press(find.text('Text me a code'));
    await until(find.textContaining('Your code is'));
    final code = RegExp(r'\d{6}').firstMatch(t.widget<Text>(find.textContaining('Your code is')).data!)![0]!;
    await t.enterText(find.byType(TextField), code);
    await press(find.widgetWithText(FilledButton, 'Sign in'));
    await until(find.textContaining('Hi, '));
    await shot('home');

    api.signal = false;
    await press(find.text('Add hours'));
    await t.enterText(find.widgetWithText(TextField, 'Hours'), '1.25');
    final place = 'Test${DateTime.now().millisecondsSinceEpoch % 100000}';
    await t.enterText(find.widgetWithText(TextField, 'Where? (optional)'), place);
    await press(find.text('Save'));
    await top();
    await until(find.textContaining('saved on this phone'));
    await shot('offline');
    api.signal = true;
    await press(find.text('Send now'));
    for (var i = 0; i < 40 && find.text('Send now').evaluate().isNotEmpty; i++) {
      await t.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('Send now'), findsNothing);
    await press(find.text('Everything I added'));
    await until(find.text('Work, $place'));
    await press(find.byIcon(Icons.delete_outline).first);
    await press(find.widgetWithText(FilledButton, 'Remove'));
    await t.pump(const Duration(seconds: 1));
    await press(find.byType(BackButton));

    if (_slip.isNotEmpty) {
      await top();
      await press(find.text('Add a payslip or paper'));
      await press(find.text('Take a photo'));
      await until(find.textContaining('read from the photo'), seconds: 40);
      await shot('slip');
      await press(find.byType(BackButton));
    }
    await press(find.text('Send my proof'));
    await press(find.byType(CheckboxListTile).last);
    await press(find.text('Make the PDF'));
    await until(find.text('Not sent yet'));
    await press(find.text('Open PDF').first);
    for (var i = 0; i < 50 && shared.isEmpty; i++) {
      await t.pump(const Duration(milliseconds: 200));
    }
    expect(shared, ['%PDF-']);
    await shot('send');
    await press(find.byType(BackButton));

    await press(find.text('Settings'));
    await press(find.text('Reminders on this phone'));
    await t.pump(const Duration(seconds: 1));
    expect(t.widgetList<SwitchListTile>(find.byType(SwitchListTile)).first.value, isTrue);
    await press(find.text('Español'));
    await until(find.text('Ajustes'));
    await shot('ajustes');
    await press(find.byType(BackButton));
    await top();
    await until(find.textContaining('Hola, '));
    await shot('es');
    await press(find.text('Ajustes'));
    await press(find.text('English'));
    await until(find.text('Settings'));
    await press(find.text('Sign out'));
    await until(find.text('Text me a code'));
    expect(api.vault, isA<MemoryVault>().having((v) => v.data.keys, 'left behind', ['lang']));
    await until(find.text('Open as a member'));
    await press(find.text('Open as a member'));
    await until(find.textContaining('Hi, '));
  });
}
