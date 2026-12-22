import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/error/app_failure.dart';

final class LoadState<T> {
  const LoadState({this.data, this.busy = false, this.failure});

  final T? data;
  final bool busy;
  final AppFailure? failure;
}

/// Data fetched from a repository, plus the actions that change it. One call
/// runs at a time.
class LoadCubit<T> extends Cubit<LoadState<T>> {
  LoadCubit(this._fetch) : super(LoadState<T>());

  final Future<T> Function() _fetch;

  Future<bool> load() async => update(_fetch);

  /// Runs [action], then fetches the data again.
  Future<bool> act(Future<void> Function() action) async {
    return update(() async {
      await action();
      return _fetch();
    });
  }

  /// Runs [action] without fetching again, for actions that leave the screen.
  Future<bool> perform(Future<void> Function() action) async {
    final data = state.data;
    if (data == null) {
      return false;
    }
    return update(() async {
      await action();
      return data;
    });
  }

  Future<bool> update(Future<T> Function() produce) async {
    if (isClosed || state.busy) {
      return false;
    }
    emit(LoadState<T>(data: state.data, busy: true));
    try {
      final data = await produce();
      if (!isClosed) {
        emit(LoadState<T>(data: data));
      }
      return true;
    } on AppFailure catch (failure) {
      if (!isClosed) {
        emit(LoadState<T>(data: state.data, failure: failure));
      }
      return false;
    }
  }
}

/// A one off action whose result is the identifier of what it opened.
class ActionCubit extends LoadCubit<String?> {
  ActionCubit() : super(() async => null);
}
