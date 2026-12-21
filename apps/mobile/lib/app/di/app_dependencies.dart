import 'package:irodori/core/config/app_config.dart';

/// Objects created once at startup and handed to the widget tree.
///
/// Repositories and clients are added here by the features that need them.
/// Tests build their own instance with fakes.
final class AppDependencies {
  const AppDependencies({required this.config});

  factory AppDependencies.production() {
    return AppDependencies(config: AppConfig.fromEnvironment());
  }

  final AppConfig config;
}
