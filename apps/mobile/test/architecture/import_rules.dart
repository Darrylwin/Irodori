/// Layer rules for the sources under `lib/`.
library;

enum Layer {
  root,
  app,
  core,
  shared,
  l10n,
  domain,
  data,
  application,
  presentation,
}

final class Unit {
  const Unit(this.layer, {this.feature});

  final Layer layer;
  final String? feature;

  @override
  String toString() => feature == null ? layer.name : '${layer.name}($feature)';
}

const String _packagePrefix = 'package:irodori/';

final RegExp _directive = RegExp(
  r'''^\s*(?:import|export)\s+['"]([^'"]+)['"]''',
  multiLine: true,
);

const Set<String> _domainDartLibraries = <String>{
  'dart:core',
  'dart:async',
  'dart:collection',
  'dart:math',
  'dart:typed_data',
};
const Set<String> _domainPackages = <String>{
  'freezed_annotation',
  'meta',
  'collection',
};
const Set<String> _uiPackages = <String>{
  'material_ui',
  'cupertino_ui',
  'go_router',
  'flutter_bloc',
  'share_plus',
  'wakelock_plus',
};
const Set<String> _ioPackages = <String>{
  'dio',
  'socket_io_client',
  'flutter_secure_storage',
  'app_links',
};

/// Maps a path relative to `lib/` (with `/` separators) to its unit, or null
/// when the path is outside the allowed layout.
Unit? classify(String path) {
  final segments = path.split('/');
  if (segments.length == 1) {
    return const Unit(Layer.root);
  }
  switch (segments.first) {
    case 'app':
      return const Unit(Layer.app);
    case 'core':
      return const Unit(Layer.core);
    case 'shared':
      return const Unit(Layer.shared);
    case 'l10n':
      return const Unit(Layer.l10n);
    case 'features':
      if (segments.length < 4) {
        return null;
      }
      final layer = switch (segments[2]) {
        'domain' => Layer.domain,
        'data' => Layer.data,
        'application' => Layer.application,
        'presentation' => Layer.presentation,
        _ => null,
      };
      return layer == null ? null : Unit(layer, feature: segments[1]);
    default:
      return null;
  }
}

/// Returns one message per forbidden import found in [source], the content of
/// the file at [path] (relative to `lib/`).
List<String> violationsIn(String path, String source) {
  final from = classify(path);
  if (from == null) {
    return <String>['$path: file is outside the allowed layout'];
  }
  final result = <String>[];
  for (final match in _directive.allMatches(source)) {
    final uri = match.group(1);
    if (uri == null) {
      continue;
    }
    final reason = _reasonToReject(from, uri);
    if (reason != null) {
      result.add('$path imports $uri: $reason');
    }
  }
  return result;
}

String? _reasonToReject(Unit from, String uri) {
  if (uri.startsWith('dart:')) {
    if (from.layer != Layer.domain || _domainDartLibraries.contains(uri)) {
      return null;
    }
    return 'domain code must stay free of platform libraries';
  }
  if (uri.startsWith(_packagePrefix)) {
    return _checkInternal(from, uri.substring(_packagePrefix.length));
  }
  if (uri.startsWith('package:')) {
    return _checkExternal(from, uri);
  }
  return 'relative imports are not allowed, use package imports';
}

String? _checkInternal(Unit from, String target) {
  final to = classify(target);
  if (to == null) {
    return 'the target is outside the allowed layout';
  }
  return _isAllowed(from, to) ? null : '$from must not depend on $to';
}

bool _isAllowed(Unit from, Unit to) {
  final sameFeature = from.feature == to.feature;
  return switch (from.layer) {
    Layer.root || Layer.app => true,
    Layer.core => to.layer == Layer.core,
    Layer.shared => const <Layer>{
      Layer.core,
      Layer.shared,
      Layer.l10n,
    }.contains(to.layer),
    Layer.l10n => false,
    Layer.domain => to.layer == Layer.core || to.layer == Layer.domain,
    Layer.data =>
      to.layer == Layer.core ||
          to.layer == Layer.domain ||
          (to.layer == Layer.data && sameFeature),
    Layer.application =>
      to.layer == Layer.core ||
          to.layer == Layer.domain ||
          ((to.layer == Layer.data || to.layer == Layer.application) &&
              sameFeature),
    Layer.presentation =>
      to.layer == Layer.core ||
          to.layer == Layer.shared ||
          to.layer == Layer.l10n ||
          to.layer == Layer.domain ||
          ((to.layer == Layer.application || to.layer == Layer.presentation) &&
              sameFeature),
  };
}

String? _checkExternal(Unit from, String uri) {
  final name = uri.substring('package:'.length).split('/').first;
  final widgetFramework =
      (name == 'flutter' && uri != 'package:flutter/foundation.dart') ||
      name == 'flutter_localizations';
  final ui = _uiPackages.contains(name) || widgetFramework;
  final io = _ioPackages.contains(name);
  return switch (from.layer) {
    Layer.domain =>
      _domainPackages.contains(name)
          ? null
          : 'domain code may only use ${_domainPackages.join(', ')}',
    Layer.application =>
      ui || io ? 'application code must not use UI or I/O packages' : null,
    Layer.data => ui ? 'data code must not use UI packages' : null,
    Layer.presentation =>
      io ? 'presentation must go through application or domain code' : null,
    Layer.core => ui ? 'core must stay free of UI packages' : null,
    Layer.shared => io ? 'shared widgets must not use I/O packages' : null,
    Layer.app || Layer.root || Layer.l10n => null,
  };
}
