import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/routing/invite_link.dart';

void main() {
  test('reads the token of app and web links', () {
    expect(inviteTokenFrom(appInviteLink('aB3_-x')), 'aB3_-x');
    expect(inviteTokenFrom(Uri.parse('https://a.test/i/abc')), 'abc');
  });

  test('ignores any other link', () {
    const others = <String>[
      'irodori://room/abc',
      'irodori://i',
      'irodori://i/a/b',
      'https://a.test/x/abc',
      'ftp://a.test/i/abc',
      'irodori://i/a%2Fb',
    ];
    for (final raw in others) {
      expect(inviteTokenFrom(Uri.parse(raw)), isNull, reason: raw);
    }
  });
}
