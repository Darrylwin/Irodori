import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/app/observability/app_bloc_observer.dart';
import 'package:irodori/app/observability/crash_reporting.dart';

/// Initializes the process, then runs the widget built by [builder].
///
/// Every uncaught error ends up in the log: framework errors, asynchronous
/// errors and errors thrown by blocs. It is also reported when crash reporting
/// is configured.
Future<void> bootstrap(Widget Function() builder) async {
  final binding = WidgetsFlutterBinding.ensureInitialized();

  FlutterError.onError = (FlutterErrorDetails details) {
    FlutterError.presentError(details);
    developer.log(
      'Framework error',
      name: 'irodori.flutter',
      level: 1000,
      error: details.exception,
      stackTrace: details.stack,
    );
  };
  binding.platformDispatcher.onError = (Object error, StackTrace stack) {
    developer.log(
      'Uncaught error',
      name: 'irodori.platform',
      level: 1000,
      error: error,
      stackTrace: stack,
    );
    return true;
  };
  await startCrashReporting();

  Bloc.observer = const AppBlocObserver();
  LicenseRegistry.addLicense(_fontLicenses);

  await SystemChrome.setPreferredOrientations(const <DeviceOrientation>[
    DeviceOrientation.portraitUp,
  ]);

  runApp(builder());
}

Stream<LicenseEntry> _fontLicenses() async* {
  for (final family in const <String>['SpaceGrotesk', 'Inter']) {
    final text = await rootBundle.loadString('assets/fonts/$family-OFL.txt');
    yield LicenseEntryWithLineBreaks(<String>[family], text);
  }
}
