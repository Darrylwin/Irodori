import 'package:irodori/shared/design/game_colors.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// Leading mark of a player row. Humans and the bot take the same width, so
/// that their names line up.
class PlayerMarker extends StatelessWidget {
  const PlayerMarker({required this.colorSlot, required this.isBot, super.key});

  final int colorSlot;
  final bool isBot;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: Spacing.l,
      child: Center(
        child: isBot
            ? const Icon(Icons.smart_toy_outlined)
            : CircleAvatar(
                radius: Spacing.s,
                backgroundColor: playerColor(colorSlot),
              ),
      ),
    );
  }
}
