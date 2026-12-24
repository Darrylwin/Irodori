import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

final List<Color> _players = <Color>[
  IrodoriColors.light.accent,
  IrodoriColors.light.blue,
  IrodoriColors.light.teal,
  IrodoriColors.light.ochre,
  const Color(0xFF7B3FA0),
  const Color(0xFF3F7D20),
  const Color(0xFFB0306A),
  const Color(0xFF5C4033),
];

/// Color of a player, by seat.
Color playerColor(int slot) => _players[slot % _players.length];

/// Dark or light text, whichever reads on a puzzle color.
Color readableOn(Color background) => background.computeLuminance() > 0.2
    ? IrodoriColors.light.ink
    : IrodoriColors.light.onAccent;
