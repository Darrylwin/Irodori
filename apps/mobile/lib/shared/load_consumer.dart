import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

/// Spinner or retry until there is data, then [builder]. Later failures are
/// shown in a snack bar.
class LoadConsumer<C extends StateStreamable<LoadState<T>>, T>
    extends StatelessWidget {
  const LoadConsumer({
    required this.builder,
    required this.onRetry,
    this.bloc,
    super.key,
  });

  final Widget Function(BuildContext context, T data, {required bool busy})
  builder;
  final VoidCallback onRetry;
  final C? bloc;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return BlocConsumer<C, LoadState<T>>(
      bloc: bloc,
      listener: (context, state) {
        final failure = state.failure;
        if (failure != null && state.data != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(failureMessage(l10n, failure))),
          );
        }
      },
      builder: (context, state) {
        final data = state.data;
        if (data != null) {
          return builder(context, data, busy: state.busy);
        }
        final failure = state.failure;
        if (failure == null) {
          return const Center(child: CircularProgressIndicator());
        }
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(failureMessage(l10n, failure), textAlign: TextAlign.center),
              const SizedBox(height: 16),
              FilledButton(onPressed: onRetry, child: Text(l10n.retry)),
            ],
          ),
        );
      },
    );
  }
}
