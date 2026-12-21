import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/bootstrap.dart';

Future<void> main() {
  return bootstrap(() => App(dependencies: AppDependencies.production()));
}
