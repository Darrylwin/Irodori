import 'dart:typed_data';

/// One character per cell, row by row: `0` to `9` then `a` to `z`. Zero is an
/// empty or non paintable cell.
abstract final class GridCodec {
  static const String _alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';

  static Uint8List decode(String text) {
    final values = Uint8List(text.length);
    for (var i = 0; i < text.length; i++) {
      final value = _alphabet.indexOf(text[i]);
      if (value < 0) {
        throw FormatException('invalid grid character', text, i);
      }
      values[i] = value;
    }
    return values;
  }

  static String encode(List<int> values) {
    final buffer = StringBuffer();
    for (final value in values) {
      RangeError.checkValueInInterval(value, 0, _alphabet.length - 1);
      buffer.write(_alphabet[value]);
    }
    return buffer.toString();
  }
}
