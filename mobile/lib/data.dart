import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'kit/api.dart';
import 'kit/session.dart';
import 'kit/ui.dart' show today;
import 'reminders.dart';

class Month {
  Month(Json j) : month = j['month'] as String, met = j['met'] == true, route = j['route'] as String?, hours = j['hours'] as num, by = {for (final e in (j['hoursBy'] as Map).entries) '${e.key}': e.value as num}, income = (j['incomeCents'] as num) / 100, hoursNeeded = j['hoursNeeded'] as num, incomeNeeded = (j['incomeNeededCents'] as num) / 100;
  final String month;
  final bool met;
  final String? route;
  final num hours, hoursNeeded, income, incomeNeeded;
  final Map<String, num> by;
}

/// The member's record as the server worked it out. The phone never decides whether a month counts.
class Member {
  Member(this.raw, {this.asOf});
  final Json raw;

  /// Set when this is a saved copy, because the server could not be reached.
  final DateTime? asOf;
  Json get _e => raw['evaluation'] as Json;
  String get name => raw['displayName'] as String;
  String get language => raw['language'] as String;
  String get status => raw['status'] as String;
  bool get met => raw['met'] == true;
  bool get letterOpen => (raw['reasons'] as List).contains('state_notice_open');
  String get deadline => raw['deadline'] as String;
  String get renewalDue => raw['renewalDue'] as String;
  String? get noticeDate => raw['noticeDate'] as String?;
  String? get noticeDueOn => raw['noticeDueOn'] as String?;
  bool get seasonal => raw['seasonalWorker'] == true;
  bool get texts => raw['smsActive'] == true;
  num get goal => raw['requiredHours'] as num;
  num get incomeGoal => (raw['requiredIncomeCents'] as num) / 100;
  Month get now => Month(_e['current'] as Json);
  List<Month> get months => [for (final m in _e['months'] as List) Month(m as Json)];
  List<String> get counted => List<String>.from(_e['qualifyingMonths'] as List);
  Json? get notice => _e['notice'] as Json?;
  Json get plan => _e['plan'] as Json;
  List<Json> get activities => List<Json>.from(raw['activities'] as List);
  List<Json> get exemptions => List<Json>.from(raw['exemptions'] as List);
  List<Json> get sendTo => List<Json>.from(raw['submit'] as List);

  /// Counted from today's date, so a saved copy never shows an old number.
  int get daysLeft => DateTime.parse('${deadline}T00:00:00Z').difference(DateTime.parse('${today()}T00:00:00Z')).inDays;
}

String? _uid(Ref ref) => ref.watch(sessionProvider.select((s) => s is SignedIn ? s.user.id : null));

final memberProvider = AsyncNotifierProvider<MemberNotifier, Member>(MemberNotifier.new);

class MemberNotifier extends AsyncNotifier<Member> {
  Api get _api => ref.read(apiProvider);
  String _key = '';
  @override
  Future<Member> build() async {
    final id = _uid(ref);
    if (id == null) throw ApiError(401, 'Your session has expired');
    _key = 'member_$id';
    return _load();
  }

  Future<Member> _load() async {
    try {
      return await _keep(await _api.get('/v1/members/me') as Json);
    } on ApiError catch (e) {
      final saved = e.offline || e.status >= 500 ? await _api.vault.read(_key) : null;
      if (saved == null) rethrow;
      final j = jsonDecode(saved) as Json;
      return Member(j['member'] as Json, asOf: DateTime.parse(j['at'] as String));
    }
  }

  Future<Member> _keep(Json j) async {
    await _api.vault.write(_key, jsonEncode({'at': DateTime.now().toUtc().toIso8601String(), 'member': j}));
    final m = Member(j);
    if (ref.mounted) ref.read(remindersProvider.notifier).plan(m).ignore();
    return m;
  }

  /// Every change to a member answers with the whole updated record.
  Future<void> put(Object? j) async {
    final m = await _keep(j as Json);
    if (ref.mounted) state = AsyncData(m);
  }

  Future<void> reload() async {
    await ref.read(outboxProvider.notifier).send();
    final m = await _load();
    if (ref.mounted) state = AsyncData(m);
  }

  Future<void> removeActivity(String id) async => put(await _api.delete('/v1/members/me/activities/$id'));
  Future<void> patch(Json body) async => put(await _api.patch('/v1/members/me', body));
}

/// One entry waiting for a connection.
class Waiting {
  const Waiting(this.body, [this.problem]);
  final Json body;

  /// Why the server refused it. Such an entry stays until the member removes it.
  final String? problem;
  String get id => body['clientId'] as String;
  Json toJson() => {'body': body, 'problem': problem};
}

/// Hours typed without signal. Kept in secure storage and sent later. Each has its own id, so the server counts it once.
final outboxProvider = NotifierProvider<Outbox, List<Waiting>>(Outbox.new);

class Outbox extends Notifier<List<Waiting>> {
  Api get _api => ref.read(apiProvider);
  String? _key;
  Future<void>? _sending;
  Future<void> _ready = Future.value();
  @override
  List<Waiting> build() {
    final id = _uid(ref);
    _key = id == null ? null : 'outbox_$id';
    if (id != null) _ready = _load();
    return const [];
  }

  Future<void> _load() async {
    final s = await _api.vault.read(_key!);
    if (s != null && ref.mounted) state = [for (final w in jsonDecode(s) as List) Waiting((w as Json)['body'] as Json, w['problem'] as String?)];
  }

  Future<void> _set(List<Waiting> next) async {
    await _api.vault.write(_key!, next.isEmpty ? null : jsonEncode(next));
    if (ref.mounted) state = next;
  }

  /// True when the server has it. False when it waits on this phone.
  Future<bool> add(Json body) async {
    await _ready;
    try {
      await ref.read(memberProvider.notifier).put(await _api.post('/v1/members/me/activities', body));
      return true;
    } on ApiError catch (e) {
      if (!e.offline) rethrow;
      await _set([...state.where((w) => w.id != body['clientId']), Waiting(body)]);
      return false;
    }
  }

  Future<void> send() => _sending ??= _send().whenComplete(() => _sending = null);
  Future<void> _send() async {
    await _ready;
    for (final w in state.where((w) => w.problem == null).toList()) {
      try {
        await ref.read(memberProvider.notifier).put(await _api.post('/v1/members/me/activities', w.body));
        await _set([...state.where((x) => x.id != w.id)]);
      } on ApiError catch (e) {
        // Still no connection, or the server is unwell: keep the rest for later.
        if (e.offline || e.status >= 500 || e.status == 401 || e.status == 429) return;
        await _set([for (final x in state) x.id == w.id ? Waiting(x.body, e.message) : x]);
      }
    }
  }

  Future<void> remove(String id) => _set([...state.where((w) => w.id != id)]);
}

final exemptionsProvider = FutureProvider<List<Json>>((ref) async => List<Json>.from((await ref.watch(apiProvider).get('/v1/rules') as Json)['exemptions'] as List));
final docsProvider = FutureProvider.autoDispose<List<Json>>((ref) async => (_uid(ref), List<Json>.from(await ref.watch(apiProvider).get('/v1/members/me/documents') as List)).$2);
final packetsProvider = FutureProvider.autoDispose<List<Json>>((ref) async => (_uid(ref), List<Json>.from(await ref.watch(apiProvider).get('/v1/members/me/submissions') as List)).$2);

/// Watches a photo until reading finishes. Gives up after half a minute.
Future<Json> waitForScan(Api api, Json doc, {Duration step = const Duration(milliseconds: 750)}) async {
  for (var i = 0; doc['ocrStatus'] == 'pending' && i < 40; i++) {
    await Future<void>.delayed(step);
    doc = await api.get('/v1/members/me/documents/${doc['id']}') as Json;
  }
  return doc;
}
