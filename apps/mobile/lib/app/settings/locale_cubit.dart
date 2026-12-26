import 'dart:developer' as developer;

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/storage/locale_store.dart';
import 'package:material_ui/material_ui.dart';

/// The language of the application. Null follows the system.
class LocaleCubit extends Cubit<Locale?> {
  LocaleCubit(this._store) : super(null);

  final LocaleStore _store;

  Future<void> load() async {
    try {
      final code = await _store.read();
      if (code != null && !isClosed) {
        emit(Locale(code));
      }
    } on Exception catch (error) {
      _log(error);
    }
  }

  Future<void> choose(String? languageCode) async {
    emit(languageCode == null ? null : Locale(languageCode));
    try {
      await _store.write(languageCode);
    } on Exception catch (error) {
      _log(error);
    }
  }

  void _log(Exception error) => developer.log(
    'Language not stored: ${error.runtimeType}',
    name: 'irodori.settings',
  );
}
