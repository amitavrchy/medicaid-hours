import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../data.dart';
import '../kit/format.dart' show amount;
import '../kit/ui.dart';
import '../labels.dart';
import '../lang.dart';

/// Adds hours, pay or school time. With [from], the numbers come from a payslip photo.
class AddPage extends ConsumerStatefulWidget {
  const AddPage({super.key, this.from});
  final Map<String, dynamic>? from;
  @override
  ConsumerState<AddPage> createState() => _AddPageState();
}

class _AddPageState extends ConsumerState<AddPage> {
  // Made once per form: if a retry arrives twice, the server counts the hours once.
  final clientId = const Uuid().v4();
  late final Map<String, dynamic>? slip = widget.from?['slip'] as Map<String, dynamic>?;
  late final hours = TextEditingController(text: _n(slip?['hours'])), income = TextEditingController(text: _n(slip?['income']));
  final credits = TextEditingController(), place = TextEditingController();
  String kind = 'work', school = 'credits';
  late String date = switch (slip?['periodEnd']) { final String d when d.compareTo(today()) <= 0 => d, _ => today() };
  Map<String, String> bad = {};
  Object? error;
  static String _n(Object? v) => v is num ? (v == v.roundToDouble() ? '${v.round()}' : '$v') : '';
  static double? _num(TextEditingController c) => switch (amount(c.text)) { final n? when n > 0 => n, _ => null };
  @override
  void dispose() {
    for (final c in [hours, income, credits, place]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    final t = ref.read(langProvider), need = t('Enter a number', 'Escriba un número'), edu = kind == 'education', h = _num(hours), pay = _num(income);
    final wantsHours = edu ? school == 'hours' : kind != 'income';
    setState(() => bad = {
          if (wantsHours && h == null) 'hours': need else if (wantsHours && widget.from == null && h! > 24) 'hours': t('One day has 24 hours at most. For a longer period, add your payslip under Papers.', 'Un día tiene 24 horas como máximo. Para un período más largo, agregue su talón de pago en Papeles.'),
          if (kind == 'income' && pay == null) 'income': need,
          if (edu && school == 'credits' && _num(credits) == null) 'credits': need,
        });
    if (bad.isNotEmpty) return;
    final sent = await ref.read(outboxProvider.notifier).add({
      'kind': kind, 'date': date, 'clientId': clientId, 'documentId': ?widget.from?['documentId'], if (place.text.trim().isNotEmpty) 'place': place.text.trim(),
      if (edu && school == 'half') 'halfTime': true, if (edu && school == 'credits') 'creditHours': _num(credits), if (wantsHours) 'hours': h, if (!edu && kind != 'community_service') 'income': ?pay,
    });
    if (!mounted) return;
    toast(context, sent ? t('Hours added', 'Horas agregadas') : t('Saved on this phone. It will be sent when you have a connection.', 'Guardado en este teléfono. Se enviará cuando tenga conexión.'));
    context.go('/');
  }

  @override
  Widget build(BuildContext context) {
    final t = ref.watch(langProvider), edu = kind == 'education', a = slip?['periodStart'] as String?, b = slip?['periodEnd'] as String?;
    return Scaffold(
      appBar: AppBar(title: Text(t('Add hours', 'Agregar horas'))),
      body: PageBody(children: [
        if (slip != null) Notice(t('These numbers were read from the photo. Check them against the payslip.', 'Estos números se leyeron de la foto. Compárelos con el talón.')),
        if (a != null && b != null && a.substring(0, 7) != b.substring(0, 7)) Notice(t('This pay period runs from ${t.d(a)} to ${t.d(b)}, so it covers two months. Enter only the hours and pay for one month here.', 'Este período va del ${t.d(a)} al ${t.d(b)} y cubre dos meses. Escriba aquí solo las horas y el pago de un mes.'), tone: Tone.warn),
        Choice(t('What did you do?', '¿Qué hizo?'), kind, [for (final k in kinds) (k, kindLabel(t, k))], (v) => setState(() => kind = v!)),
        DateBox(slip != null ? t('Last day of the pay period', 'Último día del período') : t('Which day?', '¿Qué día?'), date, (v) => setState(() => date = v!), show: t.d, last: today()),
        if (edu) Choice(t('How is your school time counted?', '¿Cómo se cuenta su tiempo de estudio?'), school, [('credits', t('Credit hours this month', 'Créditos este mes')), ('half', t('I am enrolled half-time or more', 'Medio tiempo o más')), ('hours', t('Class hours', 'Horas de clase'))], (v) => setState(() => school = v!)),
        if (edu && school == 'credits') TextBox(t('Credit hours', 'Créditos'), credits, number: true, error: bad['credits']),
        if (edu ? school == 'hours' : kind != 'income') TextBox(t('Hours', 'Horas'), hours, number: true, error: bad['hours']),
        if (!edu && kind != 'community_service') TextBox(kind == 'income' ? t('Pay before taxes', 'Pago antes de impuestos') : t('Pay before taxes (optional)', 'Pago antes de impuestos (opcional)'), income, money: true, error: bad['income']),
        TextBox(t('Where? (optional)', '¿Dónde? (opcional)'), place, hint: t('Employer, school or group', 'Empleador, escuela u organización'), max: 120, caps: TextCapitalization.words),
        Problem(error),
        WorkButton(t('Save', 'Guardar'), onPressed: save, onError: (e) => setState(() => error = e)),
      ]),
    );
  }
}
