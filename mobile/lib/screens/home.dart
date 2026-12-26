import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../data.dart';
import '../kit/format.dart' show money;
import '../kit/ui.dart';
import '../labels.dart';
import '../lang.dart';
import '../widgets.dart';

class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});
  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  @override
  void initState() {
    super.initState();
    ref.read(outboxProvider.notifier).send().ignore();
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), wait = ref.watch(outboxProvider);
    ref.listen(memberProvider, (_, v) {
      if (v.hasValue) ref.read(langProvider.notifier).suggest(v.requireValue.language);
    });
    Widget link(String to, IconData i, String label) => ListTile(contentPadding: const EdgeInsets.symmetric(horizontal: 4), minTileHeight: 58, leading: Icon(i, color: context.look.link), title: Text(label), trailing: const Icon(Icons.chevron_right), onTap: () => context.go(to));
    return Scaffold(
      appBar: AppBar(title: Text(t('80 Hours', '80 Horas'))),
      body: Loaded(ref.watch(memberProvider), retry: () => ref.invalidate(memberProvider), builder: (m) {
        final p = m.plan, now = m.now, left = p['daysLeftInMonth'] as num;
        final broken = wait.where((w) => w.problem != null).length, ready = wait.length - broken;
        return PageBody(onRefresh: ref.read(memberProvider.notifier).reload, children: [
          Text(t('Hi, ${m.name}', 'Hola, ${m.name}'), style: context.text.headlineMedium),
          if (m.asOf != null) Notice(t('No connection. This is what we saved on ${t.d(isoDay(m.asOf!.toLocal()))}.', 'Sin conexión. Esto es lo que guardamos el ${t.d(isoDay(m.asOf!.toLocal()))}.'), tone: Tone.warn),
          Due(m),
          if (ready > 0) Notice(ready == 1 ? t('1 entry is saved on this phone. It will be sent when you have a connection.', '1 anotación está guardada en este teléfono. Se enviará cuando tenga conexión.') : t('$ready entries are saved on this phone. They will be sent when you have a connection.', '$ready anotaciones están guardadas en este teléfono. Se enviarán cuando tenga conexión.'), tone: Tone.warn, action: WorkButton(t('Send now', 'Enviar ahora'), primary: false, wide: false, onPressed: ref.read(memberProvider.notifier).reload)),
          if (broken > 0) Notice(t('$broken could not be added. See why.', '$broken no se pudo agregar. Vea por qué.'), tone: Tone.bad, action: OutlinedButton(onPressed: () => context.go('/log'), child: Text(t('Look at it', 'Revisar')))),
          HoursBox(now, m),
          if (!now.met && left > 0) Text(p['achievable'] == true ? t('That is about ${t.hrs(p['hoursPerDay'] as num)} hours a day for the $left days left this month.', 'Son unas ${t.hrs(p['hoursPerDay'] as num)} horas al día en los $left días que quedan del mes.') : t('There are $left days left this month, which is not enough time for the full hours. Look at your pay, school or an exemption, or start fresh next month.', 'Quedan $left días este mes y no alcanzan para todas las horas. Revise su ingreso, la escuela o una exención, o empiece de nuevo el próximo mes.')),
          FilledButton.icon(onPressed: () => context.go('/add'), icon: const Icon(Icons.add), label: Text(t('Add hours', 'Agregar horas'))),
          OutlinedButton.icon(onPressed: () => context.go('/papers'), icon: const Icon(Icons.photo_camera_outlined), label: Text(t('Add a payslip or paper', 'Agregar talón o papel'))),
          Text(t('Your months', 'Sus meses'), style: context.text.titleLarge),
          Column(children: [for (final x in m.months) MonthRow(x, now.month)]),
          Column(children: [
            link('/letter', Icons.mail_outline, t('I got a letter from the state', 'Recibí una carta del estado')),
            const Divider(),
            link('/exempt', Icons.help_outline, t('Reasons I may not need 80 hours', 'Razones por las que quizá no necesito 80 horas')),
            const Divider(),
            link('/send', Icons.send_outlined, t('Send my proof', 'Enviar mis pruebas')),
            const Divider(),
            link('/log', Icons.list, t('Everything I added', 'Todo lo que agregué')),
            const Divider(),
            link('/settings', Icons.settings_outlined, t('Settings', 'Ajustes')),
          ]),
          Text(t('This is not a government app. The state decides whether your hours count.', 'Esta no es una aplicación del gobierno. El estado decide si sus horas cuentan.'), style: context.text.bodySmall),
        ]);
      }),
    );
  }
}

/// The one date that matters most, first on the page.
class Due extends ConsumerWidget {
  const Due(this.m, {super.key});
  final Member m;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(langProvider), open = m.letterOpen, left = m.daysLeft, n = m.notice;
    if (!open && m.met) return Notice(t('Keep your proof. Your renewal is due ${t.d(m.renewalDue)}.', 'Guarde sus pruebas. Su renovación vence el ${t.d(m.renewalDue)}.'), title: t('You have a month that counts', 'Ya tiene un mes que cuenta'), tone: Tone.good);
    final late = left < 0, count = left == 0 ? t('today', 'hoy') : left == 1 ? t('1 day left', 'falta 1 día') : t('$left days left', 'faltan $left días');
    final head = late ? (open ? t('The date to answer the state has passed', 'La fecha para responder al estado ya pasó') : t('Your renewal date has passed', 'Su fecha de renovación ya pasó')) : open ? t('Answer the state by ${t.d(m.deadline)}, $count', 'Responda al estado antes del ${t.d(m.deadline)}, $count') : t('Your renewal is due ${t.d(m.deadline)}, $count', 'Su renovación vence el ${t.d(m.deadline)}, $count');
    final body = late ? t('Call your organization today. You can ask for a fair hearing or apply again.', 'Llame hoy a su organización. Puede pedir una audiencia imparcial o volver a solicitar.') : open ? (m.met ? t('You have a month that counts. Make your PDF and send it.', 'Tiene un mes que cuenta. Cree su PDF y envíelo.') : t('Send proof of a month that counts, or tell them why you are exempt.', 'Envíe prueba de un mes que cuente o diga por qué está exento.')) : t('One full month that counts is what the state looks for before then.', 'Antes de esa fecha, el estado busca un mes completo que cuente.');
    final how = !open || late || n == null ? '' : n['printed'] == true ? t(' This is the date printed on your letter.', ' Es la fecha impresa en su carta.') : n['presumed'] == true ? t(' We counted 5 days for the mail, then 30 days to answer. If your letter shows an earlier date, use that one.', ' Contamos 5 días de correo y 30 días para responder. Si su carta muestra una fecha anterior, use esa.') : '';
    return Notice('$body$how', title: head, tone: late || m.status == 'urgent' || left <= 7 ? Tone.bad : m.status == 'at_risk' ? Tone.warn : Tone.info);
  }
}

class HoursBox extends ConsumerWidget {
  const HoursBox(this.x, this.m, {super.key});
  final Month x;
  final Member m;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(langProvider), parts = x.by.entries.where((e) => e.value > 0).toList();
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: sky, borderRadius: BorderRadius.circular(context.look.radius)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
        Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.end, spacing: 12, children: [
          Text(t.m(x.month), style: context.text.titleLarge),
          Text.rich(TextSpan(children: [TextSpan(text: t.hrs(x.hours), style: context.text.headlineMedium), TextSpan(text: ' ${t('of ${m.goal} hours', 'de ${m.goal} horas')}')])),
        ]),
        PunchCard(hours: x.hours, goal: m.goal),
        Text(x.met ? (x.route == 'hours' ? t('You reached the hours for this month.', 'Ya completó las horas de este mes.') : t('This month already counts: ${routeLabel(t, x.route)}.', 'Este mes ya cuenta: ${routeLabel(t, x.route)}.')) : t('${t.hrs(x.hoursNeeded)} more hours, or ${money(x.incomeNeeded)} more in pay before taxes, and this month counts.', 'Con ${t.hrs(x.hoursNeeded)} horas más, o ${money(x.incomeNeeded)} más de ingreso bruto, este mes cuenta.')),
        if (parts.isNotEmpty || x.income > 0) Wrap(spacing: 18, runSpacing: 4, children: [for (final e in parts) Text('${kindLabel(t, e.key)}: ${t.hrs(e.value)}', style: const TextStyle(fontWeight: FontWeight.w600)), if (x.income > 0) Text(t('Pay: ${money(x.income, cents: true)} of ${money(m.incomeGoal)}', 'Pago: ${money(x.income, cents: true)} de ${money(m.incomeGoal)}'), style: const TextStyle(fontWeight: FontWeight.w600))]),
      ]),
    );
  }
}

class MonthRow extends ConsumerWidget {
  const MonthRow(this.x, this.now, {super.key});
  final Month x;
  final String now;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(langProvider);
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 11),
      decoration: BoxDecoration(border: Border(bottom: BorderSide(color: context.look.line))),
      child: Row(children: [
        Icon(x.met ? Icons.check_circle : Icons.circle_outlined, color: x.met ? context.look.good : context.look.lineStrong, size: 22),
        const SizedBox(width: 12),
        Expanded(child: Text(t.m(x.month), style: TextStyle(fontWeight: x.month == now ? FontWeight.w700 : FontWeight.w500))),
        Text(x.met ? t('Counts: ${routeLabel(t, x.route)}', 'Cuenta: ${routeLabel(t, x.route)}') : x.month.compareTo(now) > 0 ? t('Not started', 'Sin empezar') : t('${t.hrs(x.hours)} hours', '${t.hrs(x.hours)} horas')),
      ]),
    );
  }
}

class LogPage extends ConsumerWidget {
  const LogPage({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(langProvider), wait = ref.watch(outboxProvider);
    String amounts(Map<String, dynamic> a, num? pay) => [if (a['halfTime'] == true) t('Half-time', 'Medio tiempo') else if (a['creditHours'] != null) '${t.hrs(a['creditHours'] as num)} ${t('credits', 'créditos')}' else if (a['hours'] != null) '${t.hrs(a['hours'] as num)} ${t('hours', 'horas')}', if (pay != null) money(pay, cents: true)].join(', ');
    return MemberPage(t('Everything I added', 'Todo lo que agregué'), (m) => [
          for (final w in wait)
            Box(edge: w.problem == null ? sun : context.look.bad, child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 4, children: [
              Text(kindLabel(t, w.body['kind'] as String), style: context.text.titleMedium),
              Text('${t.d(w.body['date'] as String)}. ${amounts(w.body, w.body['income'] as num?)}'),
              Text(w.problem == null ? t('Waiting for a connection', 'En espera de conexión') : t.word(w.problem!), style: TextStyle(color: w.problem == null ? context.look.warn : context.look.bad, fontWeight: FontWeight.w600)),
              TextButton(onPressed: () => ref.read(outboxProvider.notifier).remove(w.id), child: Text(t('Remove', 'Quitar'))),
            ])),
          if (m.activities.isEmpty && wait.isEmpty) Text(t('Nothing yet.', 'Todavía nada.')),
          for (final a in m.activities)
            Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text([kindLabel(t, a['kind'] as String), if (a['place'] != null) a['place']].join(', '), style: context.text.titleMedium), Text('${t.d(a['date'] as String)}. ${amounts(a, a['incomeCents'] == null ? null : (a['incomeCents'] as num) / 100)}')])),
              IconButton(
                tooltip: t('Remove ${kindLabel(t, a['kind'] as String)}, ${t.d(a['date'] as String)}', 'Quitar ${kindLabel(t, a['kind'] as String)}, ${t.d(a['date'] as String)}'),
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  if (!await confirm(context, t('Remove this entry?', '¿Quitar esta anotación?'), t('Its hours no longer count for the month.', 'Sus horas ya no contarán para el mes.'), t('Remove', 'Quitar'))) return;
                  try {
                    await ref.read(memberProvider.notifier).removeActivity(a['id'] as String);
                  } catch (e) {
                    if (context.mounted) toast(context, messageOf(e));
                  }
                },
              ),
            ]),
        ]);
  }
}
