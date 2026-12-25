import 'package:material_ui/material_ui.dart';

/// A route shown as a modal bottom sheet over the previous one.
class SheetPage<T> extends Page<T> {
  const SheetPage({required this.child, super.key});

  final Widget child;

  @override
  Route<T> createRoute(BuildContext context) {
    return ModalBottomSheetRoute<T>(
      settings: this,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => child,
    );
  }
}
