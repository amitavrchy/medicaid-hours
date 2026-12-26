import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/files.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import '../lang.dart';
import '../widgets.dart';

class SendPage extends ConsumerStatefulWidget {
  const SendPage({super.key});
  @override
  ConsumerState<SendPage> createState() => _SendPageState();
}

class _SendPageState extends ConsumerState<SendPage> {
  Set<String>? picked;
  Object? error;
  void fail(Object? e) => setState(() => error = e);
  Future<void> make(Set<String> months) async {
    await ref.read(apiProvider).post('/v1/members/me/submissions', {'months': months.toList()..sort()}, const Duration(seconds: 60));
    ref.invalidate(packetsProvider);
    if (mounted) toast(context, ref.read(langProvider)('Your summary is ready', 'Su resumen está listo'));
  }

  /// Links expire after five minutes, so each tap asks for a fresh one.
  Future<void> open(String id) async {
    final api = ref.read(apiProvider), rows = List<Json>.from(await api.get('/v1/members/me/submissions') as List);
    await ref.read(sharePdfProvider)(api, rows.firstWhere((p) => p['id'] == id)['url'] as String, 'proof-of-hours.pdf');
  }

  Future<void> sent(String id) async {
    final t = ref.read(langProvider), number = TextEditingController();
    var how = 'online', on = today();
    Object? bad;
    await sheet<void>(context, t('When did you send it?', '¿Cuándo lo envió?'), (c) => StatefulBuilder(builder: (c, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
          Choice(t('How did you send it?', '¿Cómo lo envió?'), how, [('online', t('Online', 'En línea')), ('phone', t('By phone', 'Por teléfono')), ('mail', t('By mail', 'Por correo')), ('in_person', t('In person', 'En persona'))], (v) => set(() => how = v!)),
          DateBox(t('Date', 'Fecha'), on, (v) => set(() => on = v!), show: t.d, last: today()),
          TextBox(t('Confirmation number (optional)', 'Número de confirmación (opcional)'), number, hint: t('Keep a screenshot or receipt too.', 'Guarde también una captura o recibo.'), max: 100),
          Problem(bad),
          WorkButton(t('Save', 'Guardar'), onError: (e) => set(() => bad = e), onPressed: () async {
            await ref.read(memberProvider.notifier).put(await ref.read(apiProvider).patch('/v1/members/me/submissions/$id', {'status': 'submitted', 'method': how, 'submittedOn': on, if (number.text.trim().isNotEmpty) 'confirmation': number.text.trim()}));
            ref.invalidate(packetsProvider);
            if (c.mounted) Navigator.pop(c);
          }),
        ])));
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), packets = ref.watch(packetsProvider);
    return MemberPage(t('Send my proof', 'Enviar mis pruebas'), (m) {
      final now = m.now.month, past = m.months.where((x) => x.month.compareTo(now) <= 0).toList();
      final on = picked ?? {...m.counted.where((x) => x.compareTo(now) <= 0).toList().reversed.take(1)};
      return [
        Text(t('Choose the months to show the state. We put your hours and photos into one PDF.', 'Elija los meses que quiere mostrar al estado. Ponemos sus horas y fotos en un solo PDF.')),
        Column(children: [for (final x in past) CheckboxListTile(contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading, value: on.contains(x.month), title: Text('${t.m(x.month)}${x.met ? ' (${t('counts', 'cuenta')})' : ''}'), onChanged: (v) => setState(() => picked = v! ? {...on, x.month} : ({...on}..remove(x.month))))]),
        if (past.any((x) => on.contains(x.month) && !x.met)) Notice(t('One of these months does not meet the requirement yet. You can still make the PDF.', 'Uno de estos meses todavía no cumple el requisito. Aun así puede crear el PDF.'), tone: Tone.warn),
        Problem(error),
        WorkButton(t('Make the PDF', 'Crear el PDF'), enabled: on.isNotEmpty, onPressed: () => make(on), onError: fail),
        if (packets.hasError) Problem(packets.error),
        for (final p in packets.value ?? const <Json>[])
          Box(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [
            Text((p['months'] as List).map((x) => t.m(x as String)).join(', '), style: context.text.titleMedium),
            switch (p['status']) { 'prepared' => StatusText(t('Not sent yet', 'Aún no enviado'), Tone.warn), 'submitted' => StatusText('${t('Sent', 'Enviado')} ${p['submittedOn'] == null ? '' : t.d(p['submittedOn'] as String)}', Tone.info), 'accepted' => StatusText(t('The state accepted it', 'El estado lo aceptó'), Tone.good), _ => StatusText(t('The state returned it', 'El estado lo devolvió'), Tone.bad) },
            if (p['confirmation'] != null) Text('${t('Confirmation', 'Confirmación')} ${p['confirmation']}'),
            WorkButton(t('Open PDF', 'Abrir PDF'), primary: false, icon: Icons.picture_as_pdf_outlined, onPressed: () => open(p['id'] as String), onError: fail),
            if (p['status'] == 'prepared' || p['status'] == 'rejected') FilledButton(onPressed: () => sent(p['id'] as String), child: Text(t('I sent it', 'Ya lo envié'))),
          ])),
        Text(t('Ways to send it', 'Formas de enviarlo'), style: context.text.titleLarge),
        Text(t('First compare the address and phone number with your letter from the state. If they differ, use the ones in the letter.', 'Primero compare la dirección y el teléfono con la carta del estado. Si son distintos, use los de la carta.')),
        for (final s in m.sendTo) _Way(s['label'] as String, s['value'] as String),
        Text(t('We do not send anything to the state for you. You or your helper sends the PDF.', 'Nosotros no enviamos nada al estado. Usted o su ayudante envía el PDF.'), style: context.text.bodySmall),
      ];
    });
  }
}

class _Way extends ConsumerWidget {
  const _Way(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = ref.watch(langProvider), web = value.startsWith('https://'), call = RegExp(r'^[\d-]+$').hasMatch(value);
    final name = switch (label) { 'Phone' => t('Phone', 'Teléfono'), 'Mail' => t('Mail', 'Correo'), _ => label };
    return ListTile(contentPadding: EdgeInsets.zero, leading: Icon(web ? Icons.language : call ? Icons.phone_outlined : Icons.mail_outline, color: context.look.link), title: Text(name), subtitle: Text(web ? value.substring(8) : call ? value : t(value, 'Use la dirección impresa en su aviso')), onTap: web || call ? () => launchUrl(Uri.parse(web ? value : 'tel:${value.replaceAll('-', '')}'), mode: LaunchMode.externalApplication) : null);
  }
}
