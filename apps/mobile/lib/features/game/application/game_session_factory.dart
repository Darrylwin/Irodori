import 'package:irodori/features/game/application/game_session.dart';

/// Built by the app layer, which is the only one to know the real client.
typedef GameSessionFactory = GameSession Function(
  String roomId,
  List<int> target,
);
