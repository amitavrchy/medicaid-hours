import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:timezone/timezone.dart' as tz;

import 'data.dart';
import 'kit/session.dart';
import 'lang.dart';

typedef Alarm = ({DateTime at, String title, String body});

/// The phone's own notifications. They work without signal and without text messages.
abstract class LocalNotices {
  Future<bool> allow();
  Future<void> replaceAll(List<Alarm> alarms);
}

class PhoneNotifications implements LocalNotices {
  final _p = FlutterLocalNotificationsPlugin();
  Future<void>? _started;
  Future<void> _start() => _started ??= _p.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('ic_notice'), iOS: DarwinInitializationSettings(requestAlertPermission: false, requestBadgePermission: false, requestSoundPermission: false)));
  @override
  Future<bool> allow() async {
    await _start();
    if (defaultTargetPlatform == TargetPlatform.iOS) return await _p.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>()?.requestPermissions(alert: true, sound: true) ?? false;
    return await _p.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.requestNotificationsPermission() ?? false;
  }

  @override
  Future<void> replaceAll(List<Alarm> alarms) async {
    await _start();
    await _p.cancelAllPendingNotifications();
    for (final (i, a) in alarms.indexed) {
      await _p.zonedSchedule(id: i, title: a.title, body: a.body, scheduledDate: tz.TZDateTime.from(a.at, tz.UTC), androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle, notificationDetails: const NotificationDetails(android: AndroidNotificationDetails('due', 'Deadlines', importance: Importance.high), iOS: DarwinNotificationDetails()));
    }
  }
}

final notificationsProvider = Provider<LocalNotices>((_) => PhoneNotifications());

/// What to say and when. No word about health coverage, since anyone may see a locked screen.
List<Alarm> alarmsFor(Member m, Tr t, DateTime now) {
  final due = DateTime.parse(m.deadline), out = <Alarm>[];
  DateTime nine(DateTime d, int back) => DateTime(d.year, d.month, d.day - back, 9);
  if (m.letterOpen || !m.met) {
    for (final n in [14, 7, 3, 1, 0]) {
      out.add((at: nine(due, n), title: t('80 Hours', '80 Horas'), body: n == 0 ? t('Something is due today. Open the app to see what to do.', 'Algo vence hoy. Abra la aplicación para ver qué hacer.') : n == 1 ? t('Something is due tomorrow. Open the app to see what to do.', 'Algo vence mañana. Abra la aplicación para ver qué hacer.') : t('Something is due in $n days. Open the app to see what to do.', 'Algo vence en $n días. Abra la aplicación para ver qué hacer.')));
    }
  }
  // Sunday evenings for the next eight weeks. Opening the app moves the window forward.
  final sunday = DateTime(now.year, now.month, now.day + (7 - now.weekday) % 7, 18);
  for (var w = 0; w < 8; w++) {
    out.add((at: DateTime(sunday.year, sunday.month, sunday.day + 7 * w, 18), title: t('80 Hours', '80 Horas'), body: t('Add this week\'s hours while you remember them.', 'Agregue las horas de esta semana mientras las recuerda.')));
  }
  return out.where((a) => a.at.isAfter(now)).toList()..sort((a, b) => a.at.compareTo(b.at));
}

/// Whether this phone reminds the member. Off until they ask for it.
final remindersProvider = NotifierProvider<Reminders, bool>(Reminders.new);

class Reminders extends Notifier<bool> {
  static const _key = 'reminders';
  late Future<void> _ready;
  @override
  bool build() {
    _ready = ref.read(apiProvider).vault.read(_key).then((v) {
      if (ref.mounted) state = v == 'on';
    });
    return false;
  }

  Future<bool> turn(bool on, Member m) async {
    final n = ref.read(notificationsProvider);
    if (on && !await n.allow()) return false;
    await ref.read(apiProvider).vault.write(_key, on ? 'on' : null);
    state = on;
    on ? await plan(m) : await n.replaceAll(const []);
    return true;
  }

  Future<void> plan(Member m) async {
    await _ready;
    if (ref.mounted && state) await ref.read(notificationsProvider).replaceAll(alarmsFor(m, ref.read(langProvider), DateTime.now()));
  }

  Future<void> stop() async {
    await _ready;
    if (state) await ref.read(notificationsProvider).replaceAll(const []);
    await ref.read(apiProvider).vault.write(_key, null);
    if (ref.mounted) state = false;
  }
}
