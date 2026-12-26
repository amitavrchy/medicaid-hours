import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data.dart';
import '../kit/files.dart';
import '../kit/format.dart' show money;
import '../kit/session.dart';
import '../kit/ui.dart';
import '../labels.dart';
import '../lang.dart';
import '../widgets.dart';

class PapersPage extends ConsumerStatefulWidget {
  const PapersPage({super.key});
  @override
  ConsumerState<PapersPage> createState() => _PapersPageState();
}

class _PapersPageState extends ConsumerState<PapersPage> {
  String kind = 'payslip';
  Object? error;
  void fail(Object? e) => setState(() => error = e);
  Future<void> add(bool camera) async {
    final path = await ref.read(takePhotoProvider)(camera);
    if (path == null) return;
    final api = ref.read(apiProvider), doc = await api.upload('/v1/members/me/documents', path, fields: {'kind': kind}, type: 'image/jpeg') as Map<String, dynamic>;
    ref.invalidate(docsProvider);
    if (mounted) toast(context, ref.read(langProvider)('Added', 'Agregado'));
    if (kind != 'payslip') return;
    final read = await waitForScan(api, doc);
    if (!mounted) return;
    ref.invalidate(docsProvider);
    // Straight on to the hours, while the payslip is still in their hand.
    if (_slip(read) != null) context.go('/add', extra: {'documentId': read['id'], 'slip': read['extracted']});
  }

  static Map<String, dynamic>? _slip(Map<String, dynamic> d) => switch (d['extracted']) { final Map<String, dynamic> x when d['kind'] == 'payslip' && (x['hours'] != null || x['income'] != null) => x, _ => null };

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), docs = ref.watch(docsProvider);
    return MemberPage(t('Papers', 'Papeles'), (m) => [
          Choice(t('What are you adding?', '¿Qué va a agregar?'), kind, [for (final k in papers) (k, paperLabel(t, k))], (v) => setState(() => kind = v!)),
          if (kind == 'payslip') Text(t('We read the hours and pay from a clear photo.', 'Leemos las horas y el pago de una foto clara.')),
          WorkButton(t('Take a photo', 'Tomar una foto'), icon: Icons.photo_camera_outlined, onPressed: () => add(true), onError: fail),
          WorkButton(t('Choose a photo', 'Elegir una foto'), primary: false, icon: Icons.photo_library_outlined, onPressed: () => add(false), onError: fail),
          Problem(error),
          ...switch (docs) {
            AsyncValue(value: final rows?) when rows.isEmpty => [Text(t('Nothing here yet. Payslips, a letter from your boss, or a school schedule all work as proof.', 'Todavía no hay nada. Sirven como prueba los talones de pago, una carta de su jefe o un horario escolar.'))],
            AsyncValue(value: final rows?) => [
                for (final x in rows)
                  Box(child: Builder(builder: (context) {
                    final slip = _slip(x), used = m.activities.any((a) => a['documentId'] == x['id']), refused = x['status'] == 'rejected', reading = x['ocrStatus'] == 'pending';
                    return Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 6, children: [
                      Text(paperLabel(t, x['kind'] as String), style: context.text.titleMedium),
                      Text(x['month'] != null ? t.m(x['month'] as String) : t.d(isoDay(DateTime.parse(x['createdAt'] as String).toLocal())), style: context.text.bodySmall),
                      reading ? StatusText(t('Reading the photo', 'Leyendo la foto'), Tone.neutral) : x['status'] == 'accepted' ? StatusText(t('Accepted by your helper', 'Aceptado por su ayudante'), Tone.good) : refused ? StatusText(t('Needs a new copy', 'Necesita otra copia'), Tone.bad) : StatusText(t('Waiting for a check', 'En espera de revisión'), Tone.neutral),
                      if (x['reviewNote'] != null) Text(x['reviewNote'] as String),
                      if (slip != null && !used && !refused) Text([if (slip['hours'] != null) '${t.hrs(slip['hours'] as num)} ${t('hours', 'horas')}', if (slip['income'] != null) money(slip['income'] as num, cents: true)].join(', ')),
                      if (used) Text(t('Hours added', 'Horas agregadas'), style: context.text.bodySmall),
                      if (x['kind'] == 'payslip' && !used && !refused && !reading) FilledButton(onPressed: () => context.go('/add', extra: {'documentId': x['id'], 'slip': slip ?? <String, dynamic>{}}), child: Text(t('Add these hours', 'Agregar estas horas'))),
                    ]);
                  })),
              ],
            AsyncError(:final error) => [Notice(messageOf(error), tone: Tone.bad, action: OutlinedButton(onPressed: () => ref.invalidate(docsProvider), child: Text(Words.of('Try again'))))],
            _ => [const Center(child: Padding(padding: EdgeInsets.all(20), child: CircularProgressIndicator()))],
          },
        ]);
  }
}
