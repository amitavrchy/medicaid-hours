import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/files.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import '../lang.dart';

/// Reads a state letter, says what it asks for, and saves the dates that set the deadline.
class LetterPage extends ConsumerStatefulWidget {
  const LetterPage({super.key});
  @override
  ConsumerState<LetterPage> createState() => _LetterPageState();
}

class _LetterPageState extends ConsumerState<LetterPage> {
  final text = TextEditingController();
  Json? found;
  late String? date = ref.read(memberProvider).value?.noticeDate, due = ref.read(memberProvider).value?.noticeDueOn;
  bool typing = false;
  Object? error;
  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  void show(Json l) => setState(() {
        found = l;
        date = l['noticeDate'] as String? ?? date;
        due = l['printedDeadline'] as String?;
      });
  void fail(Object? e) => setState(() => error = e);
  Future<void> photo(bool camera) async {
    final path = await ref.read(takePhotoProvider)(camera);
    if (path == null) return;
    final api = ref.read(apiProvider), x = await waitForScan(api, await api.upload('/v1/members/me/documents', path, fields: {'kind': 'state_letter'}, type: 'image/jpeg') as Json);
    if (!mounted) return;
    final read = x['extracted'];
    if (x['ocrStatus'] == 'done' && read is Json && read['en'] != null) return show(read);
    setState(() => found = {'kind': 'unknown', 'en': 'We could not read this photo. Type the date printed on the letter below, and show the letter to your organization.', 'es': 'No pudimos leer esta foto. Escriba abajo la fecha impresa en la carta y muéstrela a su organización.'});
  }

  Future<void> explain() async => show(await ref.read(apiProvider).post('/v1/letters/explain', {'text': text.text}) as Json);
  Future<void> save() async {
    await ref.read(memberProvider.notifier).patch({'noticeDate': date, 'noticeDueOn': due});
    if (!mounted) return;
    toast(context, ref.read(langProvider)('Letter dates saved', 'Fechas guardadas'));
    context.go('/');
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), f = found, by = f?['printedDeadline'] as String? ?? (f?['deadline'] as Json?)?['respondBy'] as String?;
    return Scaffold(
      appBar: AppBar(title: Text(t('Letter from the state', 'Carta del estado'))),
      body: PageBody(children: [
        Text(t('Take a photo of the letter. We tell you what it asks for and by when.', 'Tome una foto de la carta. Le decimos qué pide y para cuándo.')),
        WorkButton(t('Take a photo', 'Tomar una foto'), icon: Icons.photo_camera_outlined, onPressed: () => photo(true), onError: fail),
        WorkButton(t('Choose a photo', 'Elegir una foto'), primary: false, icon: Icons.photo_library_outlined, onPressed: () => photo(false), onError: fail),
        if (!typing) TextButton(onPressed: () => setState(() => typing = true), child: Text(t('Type or paste the words instead', 'Mejor escribir o pegar el texto'))) else ...[TextBox(t('What the letter says', 'Lo que dice la carta'), text, lines: 4, onChanged: (_) => setState(() {})), WorkButton(t('Explain it', 'Explicar'), primary: false, enabled: text.text.trim().length >= 10, onPressed: explain, onError: fail)],
        Problem(error),
        if (f != null) ...[
          Notice(f[t.lang] as String, title: t('What it means', 'Qué significa'), tone: switch (f['kind']) { 'termination' => Tone.bad, 'unknown' => Tone.warn, _ => Tone.info }),
          if (by != null) Text(t('Answer by ${t.d(by)}.', 'Responda antes del ${t.d(by)}.'), style: context.text.titleLarge),
          if (by != null) Text(f['printedDeadline'] != null ? t('This date is printed on the letter.', 'Esta fecha está impresa en la carta.') : t('We worked this out from the letter date. Check the letter for a printed date.', 'La calculamos con la fecha de la carta. Busque si la carta trae una fecha impresa.')),
          Text(t('A computer read this. Always check it against the paper.', 'Esto lo leyó una computadora. Compárelo siempre con el papel.'), style: context.text.bodySmall),
        ],
        const Divider(),
        DateBox(t('Date printed at the top of the letter', 'Fecha impresa al inicio de la carta'), date, (v) => setState(() => date = v), show: t.d, last: today(), clearable: true, hint: t('Only for a letter that says the state could not confirm your hours.', 'Solo si la carta dice que el estado no pudo confirmar sus horas.')),
        DateBox(t('Answer-by date, if printed', 'Fecha para responder, si aparece'), due, (v) => setState(() => due = v), show: t.d, first: date, clearable: true),
        WorkButton(t('Save the dates', 'Guardar las fechas'), enabled: date != null, onPressed: save, onError: fail),
      ]),
    );
  }
}
