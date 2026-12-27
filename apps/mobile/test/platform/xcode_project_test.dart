import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  // flutter_launcher_icons writes the icon name into every asset catalog
  // setting of the Xcode project, not only into the icon one.
  test('only the icon setting of the Xcode project names the icon', () {
    final damaged = File('ios/Runner.xcodeproj/project.pbxproj')
        .readAsLinesSync()
        .map((line) => line.trim())
        .where(
          (line) =>
              line.endsWith('= AppIcon;') &&
              !line.startsWith('ASSETCATALOG_COMPILER_APPICON_NAME '),
        )
        .toList();

    expect(damaged, isEmpty, reason: 'set these lines back to YES');
  });
}
