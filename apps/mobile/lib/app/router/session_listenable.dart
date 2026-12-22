import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';

/// Makes the router evaluate its redirection again on each session change.
final class SessionListenable extends ChangeNotifier {
  SessionListenable(SessionBloc session) {
    _subscription = session.stream.listen((_) => notifyListeners());
  }

  late final StreamSubscription<SessionState> _subscription;

  @override
  void dispose() {
    unawaited(_subscription.cancel());
    super.dispose();
  }
}
