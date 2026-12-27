import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

/// Empty disables reporting: clones, tests and CI send nothing.
const String _dsn = String.fromEnvironment('SENTRY_DSN');

final RegExp _invitePath = RegExp(r'(/invites/|/i/)[A-Za-z0-9_-]+');
final RegExp _jwt = RegExp(
  r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+',
);
final RegExp _refreshToken = RegExp(
  r'''(refreshToken["']?\s*[:=]\s*["']?)[A-Za-z0-9_-]+''',
);
final RegExp _email = RegExp(r'[\w.+-]+@[\w-]+(\.[\w-]+)+');

const String _hidden = '[redacted]';

/// Call after the application error handlers are set: Sentry chains them.
Future<void> startCrashReporting() async {
  if (_dsn.isEmpty) {
    return;
  }
  try {
    await SentryFlutter.init(_configure);
  } on Exception catch (error) {
    // Reporting must never prevent the application from starting.
    developer.log(
      'Crash reporting unavailable: ${error.runtimeType}',
      name: 'irodori.crash',
    );
  }
}

void _configure(SentryFlutterOptions options) {
  options
    ..dsn = _dsn
    ..environment = kReleaseMode ? 'production' : 'development'
    ..sendDefaultPii = false
    ..attachScreenshot = false
    ..beforeSend = (event, hint) => redactEvent(event);
}

/// Removes invite tokens, session tokens and email addresses.
String redact(String text) {
  return text
      .replaceAllMapped(_invitePath, (match) => '${match[1]}$_hidden')
      .replaceAllMapped(_refreshToken, (match) => '${match[1]}$_hidden')
      .replaceAll(_jwt, _hidden)
      .replaceAll(_email, _hidden);
}

SentryEvent redactEvent(SentryEvent event) {
  for (final exception in event.exceptions ?? const <SentryException>[]) {
    final value = exception.value;
    if (value != null) {
      exception.value = redact(value);
    }
  }
  final message = event.message;
  if (message != null) {
    message.formatted = redact(message.formatted);
  }
  for (final breadcrumb in event.breadcrumbs ?? const <Breadcrumb>[]) {
    final text = breadcrumb.message;
    if (text != null) {
      breadcrumb.message = redact(text);
    }
    final data = breadcrumb.data;
    if (data != null) {
      breadcrumb.data = <String, dynamic>{
        for (final MapEntry(:key, :value) in data.entries)
          key: value is String ? redact(value) : value,
      };
    }
  }
  return event;
}
