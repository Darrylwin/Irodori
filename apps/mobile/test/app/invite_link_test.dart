import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/routing/invite_link.dart';

void main() {
  test('shares an https link of the invite domain', () {
    expect(
      appInviteLink('aB3_-x').toString(),
      'https://irodori-him.vercel.app/i/aB3_-x',
    );
  });

  test('reads the token of web and custom scheme links', () {
    expect(inviteTokenFrom(appInviteLink('aB3_-x')), 'aB3_-x');
    expect(inviteTokenFrom(Uri.parse('irodori://i/abc')), 'abc');
  });

  test('ignores any other link', () {
    const others = <String>[
      'irodori://room/abc',
      'irodori://i',
      'irodori://i/a/b',
      'irodori://i/a%2Fb',
      'https://a.test/i/abc',
      'http://irodori-him.vercel.app/i/abc',
      'https://irodori-him.vercel.app/x/abc',
      'ftp://irodori-him.vercel.app/i/abc',
    ];
    for (final raw in others) {
      expect(inviteTokenFrom(Uri.parse(raw)), isNull, reason: raw);
    }
  });

  test('matches the domain declared to Android', () {
    final manifest = File('android/app/src/main/AndroidManifest.xml')
        .readAsStringSync();
    expect(manifest, contains('android:host="$inviteHost"'));
  });
}
