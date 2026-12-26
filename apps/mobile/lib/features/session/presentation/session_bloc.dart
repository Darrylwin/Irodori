import 'dart:async';

import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/session/domain/session_repository.dart';
import 'package:irodori/features/session/domain/user.dart';

sealed class SessionEvent {
  const SessionEvent();
}

final class SessionStarted extends SessionEvent {
  const SessionStarted();
}

/// A session was opened outside the bloc, by accepting an invite.
final class SessionOpened extends SessionEvent {
  const SessionOpened();
}

/// Actions of the user: one at a time, extra taps are dropped.
sealed class SessionSubmission extends SessionEvent {
  const SessionSubmission();
}

final class GuestRequested extends SessionSubmission {
  const GuestRequested(this.displayName);

  final String displayName;
}

final class LoginRequested extends SessionSubmission {
  const LoginRequested({required this.email, required this.password});

  final String email;
  final String password;
}

final class RegisterRequested extends SessionSubmission {
  const RegisterRequested({
    required this.email,
    required this.password,
    this.displayName,
  });

  final String email;
  final String password;
  final String? displayName;
}

final class RenameRequested extends SessionSubmission {
  const RenameRequested(this.displayName);

  final String displayName;
}

final class DeleteAccountRequested extends SessionSubmission {
  const DeleteAccountRequested();
}

final class LogoutRequested extends SessionSubmission {
  const LogoutRequested();
}

final class _SessionExpired extends SessionEvent {
  const _SessionExpired();
}

enum SessionStatus { unknown, restoreFailed, signedOut, signedIn }

final class SessionState {
  const SessionState({
    this.status = SessionStatus.unknown,
    this.user,
    this.busy = false,
    this.failure,
  });

  final SessionStatus status;
  final User? user;
  final bool busy;
  final AppFailure? failure;

  @override
  bool operator ==(Object other) =>
      other is SessionState &&
      other.status == status &&
      other.user == user &&
      other.busy == busy &&
      other.failure == failure;

  @override
  int get hashCode => Object.hash(status, user, busy, failure);
}

class SessionBloc extends Bloc<SessionEvent, SessionState> {
  SessionBloc(this._repository) : super(const SessionState()) {
    on<SessionStarted>(_onStarted, transformer: droppable());
    on<SessionOpened>(_onOpened, transformer: droppable());
    on<SessionSubmission>(_onSubmitted, transformer: droppable());
    on<_SessionExpired>(_onExpired);

    _expired = _repository.expired.listen((_) => add(const _SessionExpired()));
  }

  final SessionRepository _repository;
  late final StreamSubscription<void> _expired;

  @override
  Future<void> close() async {
    await _expired.cancel();
    return super.close();
  }

  Future<void> _onOpened(
    SessionOpened event,
    Emitter<SessionState> emit,
  ) async {
    emit(SessionState(status: state.status, busy: true));
    try {
      final user = await _repository.restore();
      emit(
        user == null
            ? SessionState(
                status: state.status,
                failure: const AppFailure(ErrorCode.unknown),
              )
            : SessionState(status: SessionStatus.signedIn, user: user),
      );
    } on AppFailure catch (failure) {
      emit(SessionState(status: state.status, failure: failure));
    }
  }

  Future<void> _onStarted(
    SessionStarted event,
    Emitter<SessionState> emit,
  ) async {
    emit(const SessionState());
    try {
      final user = await _repository.restore();
      emit(
        user == null
            ? const SessionState(status: SessionStatus.signedOut)
            : SessionState(status: SessionStatus.signedIn, user: user),
      );
    } on AppFailure catch (failure) {
      emit(SessionState(status: SessionStatus.restoreFailed, failure: failure));
    }
  }

  Future<void> _onSubmitted(
    SessionSubmission event,
    Emitter<SessionState> emit,
  ) async {
    emit(SessionState(status: state.status, user: state.user, busy: true));
    try {
      final User? user;
      switch (event) {
        case GuestRequested(:final displayName):
          user = await _repository.playAsGuest(displayName);
        case LoginRequested(:final email, :final password):
          user = await _repository.login(email: email, password: password);
        case RegisterRequested(
          :final email,
          :final password,
          :final displayName,
        ):
          user = await _repository.register(
            email: email,
            password: password,
            displayName: displayName,
          );
        case RenameRequested(:final displayName):
          user = await _repository.rename(displayName);
        case DeleteAccountRequested():
          await _repository.deleteAccount();
          user = null;
        case LogoutRequested():
          await _repository.logout();
          user = null;
      }
      emit(
        user == null
            ? const SessionState(status: SessionStatus.signedOut)
            : SessionState(status: SessionStatus.signedIn, user: user),
      );
    } on AppFailure catch (failure) {
      emit(
        SessionState(status: state.status, user: state.user, failure: failure),
      );
    }
  }

  void _onExpired(_SessionExpired event, Emitter<SessionState> emit) {
    emit(
      const SessionState(
        status: SessionStatus.signedOut,
        failure: AppFailure(ErrorCode.unauthenticated),
      ),
    );
  }
}
