import 'package:irodori/core/config/app_config.dart';
import 'package:irodori/core/network/api_dio.dart';
import 'package:irodori/core/network/auth_interceptor.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/secure_token_store.dart';
import 'package:irodori/features/session/data/api_session_repository.dart';
import 'package:irodori/features/session/domain/session_repository.dart';

/// Objects created once at startup and handed to the widget tree.
///
/// Tests build their own instance with fakes.
final class AppDependencies {
  const AppDependencies({required this.sessionRepository});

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
    );
  }

  final SessionRepository sessionRepository;
}
