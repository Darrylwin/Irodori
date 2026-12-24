import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/session_form.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:material_ui/material_ui.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _submit() {
    if (_form.currentState?.validate() ?? false) {
      context.read<SessionBloc>().add(GuestRequested(_name.text.trim()));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final textTheme = Theme.of(context).textTheme;
    final muted = context.colors.muted;
    final busy = context.select((SessionBloc bloc) => bloc.state.busy);
    // An expired session is reported before this screen exists.
    final expired = context.select(
      (SessionBloc bloc) =>
          bloc.state.failure?.code == ErrorCode.unauthenticated,
    );
    return SessionPage(
      formKey: _form,
      footer: Padding(
        padding: const EdgeInsets.only(top: Spacing.l),
        child: Text(
          l10n.welcomeFooter,
          textAlign: TextAlign.center,
          style: textTheme.bodySmall,
        ),
      ),
      children: <Widget>[
        const Center(child: IrodoriLogo()),
        const SizedBox(height: Spacing.m),
        // The logo already announces the name. It shrinks rather than break.
        ExcludeSemantics(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(l10n.appName, style: textTheme.displayMedium),
          ),
        ),
        const SizedBox(height: Spacing.s),
        Text(
          l10n.welcomeTagline,
          textAlign: TextAlign.center,
          style: textTheme.bodyLarge?.copyWith(color: muted),
        ),
        const SizedBox(height: Spacing.xl),
        if (expired) ...<Widget>[
          Text(l10n.errorSessionExpired, textAlign: TextAlign.center),
          const SizedBox(height: Spacing.m),
        ],
        TextFormField(
          controller: _name,
          maxLength: 24,
          textInputAction: TextInputAction.go,
          autofillHints: const <String>[AutofillHints.nickname],
          decoration: InputDecoration(
            labelText: l10n.displayNameLabel,
            errorMaxLines: 3,
          ),
          validator: (value) => validateDisplayName(l10n, value),
          onFieldSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Spacing.s),
        SubmitButton(label: l10n.playAsGuest, onPressed: _submit),
        const SizedBox(height: Spacing.s),
        TextButton(
          onPressed: busy
              ? null
              : () => unawaited(context.push<void>(RoutePaths.login)),
          child: Text(l10n.haveAccount),
        ),
      ],
    );
  }
}
