import 'package:bloc_test/bloc_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';

import '../../../support/fake_session_repository.dart';

const AppFailure _offline = AppFailure(ErrorCode.network);

void main() {
  blocTest<SessionBloc, SessionState>(
    'restores a signed in user',
    build: () => SessionBloc(FakeSessionRepository(restored: maya)),
    act: (bloc) => bloc.add(const SessionStarted()),
    expect: () => const <SessionState>[
      SessionState(),
      SessionState(status: SessionStatus.signedIn, user: maya),
    ],
  );

  blocTest<SessionBloc, SessionState>(
    'stays signed out and reports a failed guest sign in',
    build: () => SessionBloc(FakeSessionRepository(failure: _offline)),
    seed: () => const SessionState(status: SessionStatus.signedOut),
    act: (bloc) => bloc.add(const GuestRequested('Maya')),
    expect: () => const <SessionState>[
      SessionState(status: SessionStatus.signedOut, busy: true),
      SessionState(status: SessionStatus.signedOut, failure: _offline),
    ],
  );

  late FakeSessionRepository repository;

  blocTest<SessionBloc, SessionState>(
    'signs out when the server ends the session',
    build: () {
      repository = FakeSessionRepository();
      return SessionBloc(repository);
    },
    seed: () => const SessionState(status: SessionStatus.signedIn, user: maya),
    act: (_) => repository.expirations.add(null),
    expect: () => const <SessionState>[
      SessionState(
        status: SessionStatus.signedOut,
        failure: AppFailure(ErrorCode.unauthenticated),
      ),
    ],
  );
}
