/// Error codes the UI reasons about. The server sends the first group (see
/// docs/protocol.md); the client raises the `CLIENT_` group itself.
///
/// A code the client does not know maps to [unknown]: a newer server must not
/// crash an older client.
enum ErrorCode {
  validationFailed('VALIDATION_FAILED'),
  unsupportedVersion('UNSUPPORTED_VERSION'),
  unauthenticated('UNAUTHENTICATED'),
  invalidCredentials('INVALID_CREDENTIALS'),
  forbidden('FORBIDDEN'),
  notAMember('NOT_A_MEMBER'),
  removedFromRoom('REMOVED_FROM_ROOM'),
  notFound('NOT_FOUND'),
  codeInvalid('CODE_INVALID'),
  emailTaken('EMAIL_TAKEN'),
  roomFull('ROOM_FULL'),
  roomClosed('ROOM_CLOSED'),
  roomNotClosed('ROOM_NOT_CLOSED'),
  tooManyRooms('TOO_MANY_ROOMS'),
  inviteInvalid('INVITE_INVALID'),
  journalPurged('JOURNAL_PURGED'),
  rateLimited('RATE_LIMITED'),
  internal('INTERNAL'),
  cellNotPaintable('CELL_NOT_PAINTABLE'),
  nothingToUndo('NOTHING_TO_UNDO'),
  staleEpoch('STALE_EPOCH'),
  notJoined('NOT_JOINED'),

  // ASSUMPTION: client side codes, not part of the protocol.
  network('CLIENT_NETWORK'),
  timeout('CLIENT_TIMEOUT'),
  unknown('CLIENT_UNKNOWN');

  const ErrorCode(this.wire);

  /// Value carried by the protocol.
  final String wire;

  static final Map<String, ErrorCode> _byWire = <String, ErrorCode>{
    for (final code in values) code.wire: code,
  };

  static ErrorCode fromWire(String value) => _byWire[value] ?? unknown;
}
