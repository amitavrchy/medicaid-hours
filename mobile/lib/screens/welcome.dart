import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../kit/api.dart';
import '../kit/demo.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import '../lang.dart';
import '../widgets.dart';

class WelcomePage extends ConsumerStatefulWidget {
  const WelcomePage({super.key});
  @override
  ConsumerState<WelcomePage> createState() => _WelcomePageState();
}

class _WelcomePageState extends ConsumerState<WelcomePage> {
  final phone = TextEditingController(), code = TextEditingController();
  Json? sent;
  String? bad;
  Object? error;
  @override
  void dispose() {
    phone.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> ask() async {
    final t = ref.read(langProvider), ok = phone.text.replaceAll(RegExp(r'\D'), '').replaceFirst(RegExp('^1'), '').length == 10;
    setState(() => bad = ok ? null : t('Enter your 10-digit phone number', 'Escriba su número de 10 dígitos'));
    if (!ok) return;
    final r = await ref.read(apiProvider).post('/v1/otp/request', {'phone': phone.text}) as Json;
    code.clear();
    if (mounted) setState(() => sent = r);
  }

  Future<void> enter() async {
    final t = ref.read(langProvider), ok = RegExp(r'^\d{6}$').hasMatch(code.text);
    setState(() => bad = ok ? null : t('Enter the 6 numbers from the text', 'Escriba los 6 números del mensaje'));
    if (ok) await ref.read(sessionProvider.notifier).withCode(phone.text, code.text);
  }

  void fail(Object? e) => setState(() => error = e);

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), s = sent;
    return Scaffold(
      appBar: AppBar(title: Text(t('80 Hours', '80 Horas')), actions: [TextButton(style: TextButton.styleFrom(foregroundColor: Colors.white), onPressed: () => ref.read(langProvider.notifier).set(t.es ? 'en' : 'es'), child: Text(t.es ? 'English' : 'Español'))]),
      body: PageBody(children: [
        Text(t('Keep your Medicaid. Count 80 hours.', 'Conserve su Medicaid. Cuente 80 horas.'), style: context.text.headlineMedium),
        Text(t('Track your work, school or volunteering, keep your proof together, and know your deadline.', 'Anote su trabajo, estudio o voluntariado, guarde sus pruebas y conozca su fecha límite.')),
        if (s == null) ...[
          TextBox(t('Your cell phone number', 'Su número de celular'), phone, phone: true, error: bad, hint: t('Use the number you gave your clinic or helper.', 'Use el número que dio a su clínica o ayudante.'), autofill: const [AutofillHints.telephoneNumberNational]),
          Problem(error),
          WorkButton(t('Text me a code', 'Enviarme un código'), onPressed: ask, onError: fail),
        ] else ...[
          Text(t('If this number is enrolled, a code is on its way.', 'Si este número está inscrito, el código va en camino.')),
          if (s['devCode'] != null) Notice('${t('No text was sent. Your code is', 'No se envió ningún mensaje. Su código es')} ${s['devCode']}', title: t('Test mode', 'Modo de prueba'), tone: Tone.warn),
          TextField(controller: code, autofocus: true, keyboardType: TextInputType.number, autofillHints: const [AutofillHints.oneTimeCode], inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)], style: context.text.titleLarge!.copyWith(letterSpacing: 6), decoration: InputDecoration(labelText: t('6-digit code', 'Código de 6 dígitos'), errorText: bad)),
          Problem(error),
          WorkButton(t('Sign in', 'Entrar'), onPressed: enter, onError: fail),
          TextButton(onPressed: () => setState(() => (sent = null, bad = null, error = null)), child: Text(t('Use a different number', 'Usar otro número'))),
        ],
        // The key makes it draw again in the other language.
        DemoDoors(const ['MEMBER'], key: ValueKey(t.lang)),
        const SizedBox(height: 8),
        const PunchCard(hours: 52.5),
        Text(t('Each box is one hour. Each column is an eight-hour day. Fill ten columns and the month counts.', 'Cada cuadro es una hora. Cada columna es un día de ocho horas. Llene diez columnas y el mes cuenta.'), style: context.text.bodySmall),
        Text(t('No account yet? Ask your clinic or community organization to add you. This is not a government app. The state decides whether your hours count.', '¿Aún no tiene cuenta? Pida a su clínica u organización comunitaria que lo agregue. Esta no es una aplicación del gobierno. El estado decide si sus horas cuentan.'), style: context.text.bodySmall),
      ]),
    );
  }
}
