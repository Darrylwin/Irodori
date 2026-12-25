typedef TimelapsePage = ({List<Map<int, int>> steps, int? nextSeq});

/// Validates one page of drawing events. [after] is the position that was
/// asked for: the next one must be further, or paging would never end.
TimelapsePage parseTimelapsePage(Object? raw, {required int after}) {
  if (raw
      case {'events': final List<dynamic> events, 'nextSeq': final int? nextSeq}
      when nextSeq == null || nextSeq > after) {
    return (steps: events.map(_step).toList(), nextSeq: nextSeq);
  }
  throw const FormatException('invalid timelapse page');
}

Map<int, int> _step(Object? event) {
  if (event case {'payload': {'cells': final List<dynamic> cells}}) {
    final step = <int, int>{};
    for (final Object? cell in cells) {
      if (cell case [final int index, final int color] when index >= 0) {
        step[index] = color;
      } else {
        throw const FormatException('invalid timelapse cell');
      }
    }
    return step;
  }
  throw const FormatException('invalid timelapse event');
}
