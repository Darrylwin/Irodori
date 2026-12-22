enum UserKind { guest, account }

final class User {
  const User({
    required this.id,
    required this.kind,
    required this.displayName,
    this.email,
  });

  final String id;
  final UserKind kind;
  final String displayName;
  final String? email;

  @override
  bool operator ==(Object other) =>
      other is User &&
      other.id == id &&
      other.kind == kind &&
      other.displayName == displayName &&
      other.email == email;

  @override
  int get hashCode => Object.hash(id, kind, displayName, email);
}
