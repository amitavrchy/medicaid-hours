import 'dart:ui' show PlatformDispatcher;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'kit/format.dart' as f;
import 'kit/session.dart';
import 'kit/ui.dart';

/// Words from the shared kit and from the API that members can meet.
const _es = {
  'Look around without an account': 'Explore sin una cuenta',
  'This is a demo. Every person and record in it is made up.': 'Esto es una demostración. Todas las personas y los datos son inventados.',
  'Open as': 'Abrir como',
  'A member': 'Un miembro',
  'Close': 'Cerrar', 'Clear': 'Borrar', 'Cancel': 'Cancelar', 'Loading': 'Cargando', 'Not set': 'Sin fecha', 'Try again': 'Intentar de nuevo',
  'Cannot reach the server. Check your connection and try again.': 'No hay conexión con el servidor. Revise su internet e intente de nuevo.',
  'Something went wrong. Try again.': 'Algo salió mal. Intente de nuevo.',
  'The file could not be opened. Try again.': 'No se pudo abrir el archivo. Intente de nuevo.',
  'The camera or photos could not be opened. Allow access in your phone settings.': 'No se pudo abrir la cámara o las fotos. Permita el acceso en los ajustes del teléfono.',
  'That code is not correct or has expired': 'Ese código no es correcto o ya venció',
  'Enter a 10-digit US phone number': 'Escriba un número de EE. UU. de 10 dígitos',
  'A single day cannot have more than 24 hours. Attach a payslip to log a longer period.': 'Un solo día no puede tener más de 24 horas. Agregue un talón de pago para un período más largo.',
  'That would be more than 24 hours on one day': 'Serían más de 24 horas en un mismo día',
  'You can only log days that have happened': 'Solo puede anotar días que ya pasaron',
  'The answer-by date must be after the letter date': 'La fecha para responder debe ser posterior a la fecha de la carta',
  'The letter date cannot be in the future': 'La fecha de la carta no puede ser futura',
  'The date cannot be in the future': 'La fecha no puede ser futura',
  'The period between renewals cannot be longer than a year': 'El período entre renovaciones no puede pasar de un año',
  'The renewal date must be after the period starts': 'La fecha de renovación debe ser posterior al inicio del período',
  'Upload a PDF, PNG or JPEG file': 'Suba un archivo PDF, PNG o JPEG',
  'Files must be 10 MB or smaller': 'Los archivos deben pesar 10 MB o menos',
  'Your session has expired': 'Su sesión venció',
};
const _mesesEs = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/// Both languages sit side by side in the code, so neither can fall behind.
class Tr {
  const Tr(this.lang);
  final String lang;
  bool get es => lang == 'es';
  String call(String en, String spanish) => es ? spanish : en;
  String d(String iso) => es ? '${int.parse(iso.substring(8, 10))} de ${_mesesEs[int.parse(iso.substring(5, 7)) - 1]} de ${iso.substring(0, 4)}' : f.day(iso);
  String m(String ym) => es ? '${_mesesEs[int.parse(ym.substring(5, 7)) - 1]} de ${ym.substring(0, 4)}' : f.monthOf(ym);
  String hrs(num n) => n == n.roundToDouble() ? '${n.round()}' : n.toStringAsFixed(2).replaceFirst(RegExp(r'0$'), '');
  String word(String s) => es ? _es[s] ?? s : s;
}

final langProvider = NotifierProvider<LangNotifier, Tr>(LangNotifier.new);

class LangNotifier extends Notifier<Tr> {
  @override
  Tr build() {
    _load();
    return _use(PlatformDispatcher.instance.locale.languageCode == 'es' ? 'es' : 'en');
  }

  Tr _use(String l) {
    final t = Tr(l);
    Words.of = t.word;
    return t;
  }

  Future<void> _load() async {
    final saved = await ref.read(apiProvider).vault.read('lang');
    if (saved != null && ref.mounted && saved != state.lang) state = _use(saved);
  }

  Future<void> set(String l) async {
    state = _use(l);
    await ref.read(apiProvider).vault.write('lang', l);
  }

  /// The language on file, unless one was picked on this phone.
  Future<void> suggest(String l) async {
    if (l != state.lang && await ref.read(apiProvider).vault.read('lang') == null && ref.mounted) state = _use(l);
  }
}
