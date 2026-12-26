import 'package:app_links/app_links.dart';
import 'package:irodori/app/device/plus_wake_lock.dart';
import 'package:irodori/core/config/app_config.dart';
import 'package:irodori/core/device/wake_lock.dart';
import 'package:irodori/core/network/api_dio.dart';
import 'package:irodori/core/network/auth_interceptor.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/locale_store.dart';
import 'package:irodori/core/storage/secure_token_store.dart';
import 'package:irodori/features/catalog/data/api_catalog_repository.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/game/data/socket_realtime_client.dart';
import 'package:irodori/features/rooms/data/api_rooms_repository.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/session/data/api_session_repository.dart';
import 'package:irodori/features/session/domain/session_repository.dart';

/// Objects created once at startup and handed to the widget tree.
///
/// Tests build their own instance with fakes.
final class AppDependencies {
  const AppDependencies({
    required this.sessionRepository,
    required this.catalogRepository,
    required this.roomsRepository,
    required this.links,
    required this.gameSessionFactory,
    this.localeStore = const VolatileLocaleStore(),
    this.wakeLock = const NoWakeLock(),
  });

  factory AppDependencies.production() {
    final config = AppConfig.fromEnvironment();
    final tokens = TokenManager(
      store: const SecureTokenStore(),
      refreshClient: createApiDio(config.restBaseUri),
    );
    final client = createApiDio(config.restBaseUri);
    client.interceptors.add(AuthInterceptor(tokens: tokens, client: client));
    return AppDependencies(
      sessionRepository: ApiSessionRepository(client: client, tokens: tokens),
      catalogRepository: ApiCatalogRepository(client),
      roomsRepository: ApiRoomsRepository(client: client, tokens: tokens),
      links: AppLinks().uriLinkStream,
      gameSessionFactory: (roomId, target) => GameSession(
        client: SocketRealtimeClient(playUri: config.playUri, tokens: tokens),
        roomId: roomId,
        target: target,
      ),
      localeStore: const SecureLocaleStore(),
      wakeLock: const PlusWakeLock(),
    );
  }

  final SessionRepository sessionRepository;
  final CatalogRepository catalogRepository;
  final RoomsRepository roomsRepository;
  final Stream<Uri> links;
  final GameSessionFactory gameSessionFactory;
  final LocaleStore localeStore;
  final WakeLock wakeLock;
}
