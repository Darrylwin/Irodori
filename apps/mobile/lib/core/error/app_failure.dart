import 'package:irodori/core/error/error_code.dart';

/// A typed failure raised by the data layer.
///
/// The UI picks its localized text from [code]. [message] is meant for logs.
final class AppFailure implements Exception {
  const AppFailure(this.code, {this.message, this.retryAfter});

  final ErrorCode code;
  final String? message;

  /// Delay requested by the server (`Retry-After`), when there is one.
  final Duration? retryAfter;

  @override
  String toString() {
    final detail = message;
    return detail == null
        ? 'AppFailure(${code.wire})'
        : 'AppFailure(${code.wire}: $detail)';
  }
}
