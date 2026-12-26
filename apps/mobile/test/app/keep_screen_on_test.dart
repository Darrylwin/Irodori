import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/device/keep_screen_on.dart';
import 'package:irodori/core/device/wake_lock.dart';
import 'package:material_ui/material_ui.dart';

final class _RecordingWakeLock implements WakeLock {
  final List<String> calls = <String>[];

  @override
  Future<void> enable() async => calls.add('enable');

  @override
  Future<void> disable() async => calls.add('disable');
}

void main() {
  testWidgets('holds the screen only while shown', (tester) async {
    final wakeLock = _RecordingWakeLock();

    Widget tree(Widget child) =>
        RepositoryProvider<WakeLock>.value(value: wakeLock, child: child);

    await tester.pumpWidget(tree(const KeepScreenOn(child: SizedBox.shrink())));
    expect(wakeLock.calls, <String>['enable']);

    await tester.pumpWidget(tree(const SizedBox.shrink()));
    expect(wakeLock.calls, <String>['enable', 'disable']);
  });
}
