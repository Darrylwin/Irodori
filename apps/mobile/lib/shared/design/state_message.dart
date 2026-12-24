import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// Full area message for the empty, error and refused states.
class StateMessage extends StatelessWidget {
  const StateMessage({
    required this.icon,
    required this.message,
    this.actionLabel,
    this.onAction,
    this.scrollable = true,
    super.key,
  });

  final IconData icon;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  /// False when a parent already scrolls.
  final bool scrollable;

  @override
  Widget build(BuildContext context) {
    final label = actionLabel;
    final content = Padding(
      padding: const EdgeInsets.all(Spacing.l),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          ExcludeSemantics(
            child: Icon(icon, size: 48, color: context.colors.muted),
          ),
          const SizedBox(height: Spacing.m),
          Semantics(
            liveRegion: true,
            child: Text(message, textAlign: TextAlign.center),
          ),
          if (label != null) ...<Widget>[
            const SizedBox(height: Spacing.l),
            FilledButton(onPressed: onAction, child: Text(label)),
          ],
        ],
      ),
    );
    return Center(
      child: scrollable ? SingleChildScrollView(child: content) : content,
    );
  }
}
