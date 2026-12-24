import 'dart:math';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:material_ui/material_ui.dart';

/// Keeps forms readable on tablets and in wide windows.
const double _maxFormWidth = 420;

String? validateEmail(AppLocalizations l10n, String? value) {
  return (value ?? '').contains('@') ? null : l10n.emailInvalid;
}

/// Scrollable page shared by the session screens. It shows the failures of the
/// visible screen and leaves it once an account is signed in.
class SessionPage extends StatelessWidget {
  const SessionPage({
    required this.formKey,
    required this.children,
    this.title,
    this.footer,
    super.key,
  });

  final GlobalKey<FormState> formKey;
  final List<Widget> children;
  final String? title;

  /// Stays at the bottom while the page is tall enough.
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final heading = title;
    return BlocListener<SessionBloc, SessionState>(
      listenWhen: (previous, current) =>
          previous.failure != current.failure || previous.user != current.user,
      listener: (context, state) {
        if (!(ModalRoute.of(context)?.isCurrent ?? false)) {
          return;
        }
        final failure = state.failure;
        if (failure != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                failureMessage(AppLocalizations.of(context), failure),
              ),
            ),
          );
        } else if (state.status == SessionStatus.signedIn) {
          context.go(RoutePaths.home);
        }
      },
      child: Scaffold(
        appBar: heading == null ? null : AppBar(title: Text(heading)),
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, constraints) => SingleChildScrollView(
              padding: const EdgeInsets.all(Spacing.l),
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: _maxFormWidth,
                    minHeight: max(0.0, constraints.maxHeight - 2 * Spacing.l),
                  ),
                  child: Form(
                    key: formKey,
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        const SizedBox.shrink(),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: children,
                        ),
                        footer ?? const SizedBox.shrink(),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class SubmitButton extends StatelessWidget {
  const SubmitButton({required this.label, required this.onPressed, super.key});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final busy = context.select((SessionBloc bloc) => bloc.state.busy);
    return FilledButton(
      onPressed: busy ? null : onPressed,
      child: busy
          ? SizedBox.square(
              dimension: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                semanticsLabel: label,
              ),
            )
          : Text(label, textAlign: TextAlign.center),
    );
  }
}
