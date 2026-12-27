import 'dart:math' show max;

import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// Keeps forms readable on tablets and in wide windows.
const double _maxFormWidth = 420;

/// Scrollable body of a form: centered while it fits, with an optional footer
/// kept at the bottom.
class FormPage extends StatelessWidget {
  const FormPage({required this.children, this.footer, super.key});

  final List<Widget> children;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        padding: const EdgeInsets.all(Spacing.page),
        child: Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: _maxFormWidth,
              minHeight: max(0.0, constraints.maxHeight - 2 * Spacing.page),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                const SizedBox.shrink(),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: children,
                ),
                footer ?? const SizedBox.shrink(),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
