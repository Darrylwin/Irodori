import 'package:flutter/foundation.dart';

/// An invite link waiting for the session to be known.
final class PendingInvite extends ChangeNotifier {
  String? _token;

  void open(String token) {
    _token = token;
    notifyListeners();
  }

  /// Returns the waiting token once.
  String? take() {
    final token = _token;
    _token = null;
    return token;
  }
}
