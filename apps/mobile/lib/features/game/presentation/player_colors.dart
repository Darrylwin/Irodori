import 'dart:ui';

const List<Color> _slots = <Color>[
  Color(0xFFC8401F),
  Color(0xFF2F5DA8),
  Color(0xFF1F8A7A),
  Color(0xFFE9A23B),
  Color(0xFF7B3FA0),
  Color(0xFF3F7D20),
  Color(0xFFB0306A),
  Color(0xFF5C4033),
];

Color playerColor(int slot) => _slots[slot % _slots.length];
