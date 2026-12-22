import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/l10n/app_localizations.dart';

/// Localized text of a failure, chosen from its code only.
String failureMessage(AppLocalizations l10n, AppFailure failure) {
  return switch (failure.code) {
    ErrorCode.validationFailed => l10n.errorValidation,
    ErrorCode.unsupportedVersion => l10n.errorUnsupportedVersion,
    ErrorCode.unauthenticated => l10n.errorSessionExpired,
    ErrorCode.invalidCredentials => l10n.errorInvalidCredentials,
    ErrorCode.forbidden => l10n.errorForbidden,
    ErrorCode.notAMember => l10n.errorNotAMember,
    ErrorCode.removedFromRoom => l10n.errorRemoved,
    ErrorCode.notFound => l10n.errorNotFound,
    ErrorCode.codeInvalid => l10n.errorCodeInvalid,
    ErrorCode.emailTaken => l10n.errorEmailTaken,
    ErrorCode.roomFull => l10n.errorRoomFull,
    ErrorCode.roomClosed => l10n.errorRoomClosed,
    ErrorCode.roomNotClosed => l10n.errorRoomNotClosed,
    ErrorCode.tooManyRooms => l10n.errorTooManyRooms,
    ErrorCode.inviteInvalid => l10n.errorInviteInvalid,
    ErrorCode.journalPurged => l10n.errorJournalPurged,
    ErrorCode.rateLimited => l10n.errorRateLimited,
    ErrorCode.network => l10n.errorNetwork,
    ErrorCode.timeout => l10n.errorTimeout,
    ErrorCode.cellNotPaintable => l10n.errorCellNotPaintable,
    ErrorCode.nothingToUndo => l10n.errorNothingToUndo,
    ErrorCode.internal ||
    ErrorCode.staleEpoch ||
    ErrorCode.notJoined ||
    ErrorCode.unknown => l10n.errorGeneric,
  };
}
