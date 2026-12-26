import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import '../lang.dart';
import '../reminders.dart';
import '../widgets.dart';

class SettingsPage extends ConsumerStatefulWidget {
  const SettingsPage({super.key});
  @override
  ConsumerState<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends ConsumerState<SettingsPage> {
  bool busy = false;
  Object? error;
  Future<void> run(Future<void> Function() f) async {
    setState(() => (busy = true, error = null));
    try {
      await f();
    } catch (e) {
      if (mounted) setState(() => error = e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> put(Json b) => run(() => ref.read(memberProvider.notifier).patch(b));
  Future<void> leave() async {
    final t = ref.read(langProvider), n = ref.read(outboxProvider).length;
    if (n > 0 && !await confirm(context, t('Sign out now?', '¿Salir ahora?'), t('$n not sent yet. It stays on this phone and is sent the next time you sign in here.', '$n sin enviar. Se queda en este teléfono y se enviará cuando vuelva a entrar aquí.'), t('Sign out', 'Salir'))) return;
    final user = ref.read(sessionProvider);
    await ref.read(remindersProvider.notifier).stop();
    if (user is SignedIn) await ref.read(apiProvider).vault.write('member_${user.user.id}', null);
    await ref.read(sessionProvider.notifier).signOut();
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), remind = ref.watch(remindersProvider);
    Widget flip(String title, String note, bool v, ValueChanged<bool> on) => SwitchListTile(contentPadding: EdgeInsets.zero, value: v, onChanged: busy ? null : on, title: Text(title), subtitle: Text(note));
    return MemberPage(t('Settings', 'Ajustes'), (m) => [
          Problem(error),
          Text(t('Language', 'Idioma'), style: context.text.titleMedium),
          SegmentedButton<String>(segments: const [ButtonSegment(value: 'en', label: Text('English')), ButtonSegment(value: 'es', label: Text('Español'))], selected: {t.lang}, onSelectionChanged: (s) {
            ref.read(langProvider.notifier).set(s.first);
            put({'language': s.first});
          }),
          flip(t('Reminders on this phone', 'Recordatorios en este teléfono'), t('Before a deadline, and on Sundays to add your hours. Works without a connection.', 'Antes de una fecha límite y los domingos para agregar sus horas. Funciona sin conexión.'), remind, (v) => run(() async {
                if (!await ref.read(remindersProvider.notifier).turn(v, m) && context.mounted) toast(context, t('Allow notifications for this app in your phone settings.', 'Permita las notificaciones de esta aplicación en los ajustes del teléfono.'));
              })),
          flip(t('Text me reminders', 'Recordatorios por mensaje'), t('Message and data rates may apply. Reply STOP at any time to end them.', 'Pueden aplicar tarifas. Responda ALTO en cualquier momento para cancelarlos.'), m.texts, (v) => put({'smsConsent': v})),
          flip(t('My work is seasonal', 'Mi trabajo es de temporada'), t('Then the state may average my pay over six months.', 'Entonces el estado puede promediar mi pago de seis meses.'), m.seasonal, (v) => put({'seasonalWorker': v})),
          DateBox(t('My renewal date', 'Mi fecha de renovación'), m.renewalDue, (v) => put({'renewalDue': v}), show: t.d, hint: t('It is on your last Medicaid letter.', 'Está en su última carta de Medicaid.')),
          WorkButton(t('Sign out', 'Salir'), primary: false, onPressed: leave),
          TextButton(onPressed: () => showLicensePage(context: context), child: Text(t('Open-source licences', 'Licencias de código abierto'))),
        ]);
  }
}
