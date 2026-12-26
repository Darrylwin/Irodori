import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/device/wake_lock.dart';
import 'package:material_ui/material_ui.dart';

/// Keeps the screen on while [child] is on the navigation stack.
class KeepScreenOn extends StatefulWidget {
  const KeepScreenOn({required this.child, super.key});

  final Widget child;

  @override
  State<KeepScreenOn> createState() => _KeepScreenOnState();
}

class _KeepScreenOnState extends State<KeepScreenOn> {
  late final WakeLock _wakeLock = context.read<WakeLock>();

  @override
  void initState() {
    super.initState();
    unawaited(_wakeLock.enable());
  }

  @override
  void dispose() {
    unawaited(_wakeLock.disable());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
