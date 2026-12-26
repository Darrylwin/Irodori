import 'dart:math';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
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
/// visible screen under the form, and leaves it once an account is signed in.
class SessionPage extends StatefulWidget {
  const SessionPage({
    required this.formKey,
    required this.children,
    this.title,
    this.footer,
    this.destination = RoutePaths.home,
    super.key,
  });

  final GlobalKey<FormState> formKey;
  final List<Widget> children;
  final String? title;

  /// Stays at the bottom while the page is tall enough.
  final Widget? footer;

  /// Where to go once signed in.
  final String destination;

  @override
  State<SessionPage> createState() => _SessionPageState();
}

class _SessionPageState extends State<SessionPage> {
  AppFailure? _failure;

  @override
  void initState() {
    super.initState();
    // Only an expired session is reported before the screen exists. Any other
    // failure belongs to the screen that caused it.
    final failure = context.read<SessionBloc>().state.failure;
    if (failure?.code == ErrorCode.unauthenticated) {
      _failure = failure;
    }
  }

  @override
  Widget build(BuildContext context) {
    final heading = widget.title;
    final failure = _failure;
    return BlocListener<SessionBloc, SessionState>(
      listenWhen: (previous, current) =>
          previous.failure != current.failure || previous.user != current.user,
      listener: (context, state) {
        if (!(ModalRoute.of(context)?.isCurrent ?? false)) {
          return;
        }
        setState(() => _failure = state.failure);
        if (state.failure == null && state.status == SessionStatus.signedIn) {
          context.go(widget.destination);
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
                    key: widget.formKey,
                    child: AutofillGroup(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          const SizedBox.shrink(),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              ...widget.children,
                              if (failure != null) _error(context, failure),
                            ],
                          ),
                          widget.footer ?? const SizedBox.shrink(),
                        ],
                      ),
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

  Widget _error(BuildContext context, AppFailure failure) {
    return Padding(
      padding: const EdgeInsets.only(top: Spacing.m),
      child: Semantics(
        liveRegion: true,
        child: Text(
          failureMessage(AppLocalizations.of(context), failure),
          textAlign: TextAlign.center,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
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
