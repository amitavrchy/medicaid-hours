import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import '../lang.dart';
import '../widgets.dart';

class ExemptPage extends ConsumerStatefulWidget {
  const ExemptPage({super.key});
  @override
  ConsumerState<ExemptPage> createState() => _ExemptPageState();
}

class _ExemptPageState extends ConsumerState<ExemptPage> {
  Future<void> claim(Json e) async {
    final t = ref.read(langProvider);
    String from = '${today().substring(0, 7)}-01';
    String? to;
    Object? error;
    await sheet<void>(context, e[t.lang] as String, (c) => StatefulBuilder(builder: (c, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
          DateBox(t('Since when?', '¿Desde cuándo?'), from, (v) => set(() => from = v!), show: t.d),
          DateBox(t('Until (if you know)', 'Hasta (si lo sabe)'), to, (v) => set(() => to = v), show: t.d, first: from, clearable: true),
          Text(t('We save only the reason and dates. Do not add medical details.', 'Solo guardamos la razón y las fechas. No agregue detalles médicos.'), style: context.text.bodySmall),
          Problem(error),
          WorkButton(t('Save', 'Guardar'), onError: (x) => set(() => error = x), onPressed: () async {
            await ref.read(memberProvider.notifier).put(await ref.read(apiProvider).post('/v1/members/me/exemptions', {'code': e['code'], 'startsOn': from, 'endsOn': ?to}));
            if (c.mounted) Navigator.pop(c);
            if (mounted) toast(context, t('Saved', 'Guardado'));
          }),
        ])));
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), rules = ref.watch(exemptionsProvider);
    return MemberPage(t('Reasons you may be exempt', 'Razones de exención'), (m) => [
          Text(t('If one of these is true for you, tap it, then tell your helper and the state. The state makes the decision and may ask for proof.', 'Si alguna es cierta para usted, tóquela y avise a su ayudante y al estado. El estado decide y puede pedir pruebas.')),
          for (final e in m.exemptions)
            Box(child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 4, children: [
              Text(rules.value?.where((x) => x['code'] == e['code']).firstOrNull?[t.lang] as String? ?? '${e['code']}', style: context.text.titleMedium),
              Text('${t('From', 'Desde')} ${t.d(e['startsOn'] as String)}${e['endsOn'] == null ? '' : ' ${t('to', 'hasta')} ${t.d(e['endsOn'] as String)}'}'),
              switch (e['status']) { 'confirmed' => StatusText(t('Confirmed', 'Confirmada'), Tone.good), 'rejected' => StatusText(t('Not accepted', 'No aceptada'), Tone.bad), _ => StatusText(t('Not checked yet', 'Sin revisar'), Tone.neutral) },
            ])),
          if (rules.hasError) Notice(messageOf(rules.error!), tone: Tone.bad, action: OutlinedButton(onPressed: () => ref.invalidate(exemptionsProvider), child: Text(Words.of('Try again')))),
          Column(children: [for (final e in rules.value ?? const <Json>[]) ...[ListTile(contentPadding: EdgeInsets.zero, title: Text(e[t.lang] as String), trailing: const Icon(Icons.chevron_right), onTap: () => claim(e)), const Divider()]]),
        ]);
  }
}
