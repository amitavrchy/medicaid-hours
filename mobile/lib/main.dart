import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'kit/api.dart';
import 'kit/session.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks(['Atkinson Hyperlegible Next'], await rootBundle.loadString('assets/fonts/OFL-Atkinson.txt'));
  });
  runApp(ProviderScope(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api(defaultApiUrl(3002), SecureVault()))], child: const HoursApp()));
}
