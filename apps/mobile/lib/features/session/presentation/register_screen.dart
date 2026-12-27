import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/password_field.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/session_form.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:material_ui/material_ui.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({this.destination = RoutePaths.home, super.key});

  final String destination;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _name = TextEditingController();
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _submit({required bool needsName}) {
    if (_form.currentState?.validate() ?? false) {
      context.read<SessionBloc>().add(
        RegisterRequested(
          email: _email.text.trim(),
          password: _password.text,
          displayName: needsName ? _name.text.trim() : null,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final busy = context.select((SessionBloc bloc) => bloc.state.busy);
    // A guest keeps its nickname.
    final needsName = context.select(
      (SessionBloc bloc) => bloc.state.user == null,
    );
    return SessionPage(
      formKey: _form,
      title: l10n.createAccount,
      destination: widget.destination,
      children: <Widget>[
        const Center(child: IrodoriLogo(size: 72)),
        const SizedBox(height: Spacing.m),
        Text(
          l10n.keepGames,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.headlineMedium,
        ),
        const SizedBox(height: Spacing.l),
        if (needsName) ...<Widget>[
          TextFormField(
            controller: _name,
            maxLength: 24,
            textInputAction: TextInputAction.next,
            decoration: InputDecoration(
              labelText: l10n.displayNameLabel,
              errorMaxLines: 3,
            ),
            validator: (value) => validateDisplayName(l10n, value),
          ),
          const SizedBox(height: Spacing.s),
        ],
        TextFormField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const <String>[AutofillHints.email],
          decoration: InputDecoration(labelText: l10n.emailLabel),
          validator: (value) => validateEmail(l10n, value),
        ),
        const SizedBox(height: Spacing.m),
        PasswordField(
          controller: _password,
          autofillHint: AutofillHints.newPassword,
          helperText: l10n.passwordInvalid,
          validator: (value) {
            final length = (value ?? '').length;
            return length < 10 || length > 128 ? l10n.passwordInvalid : null;
          },
          onSubmitted: () => _submit(needsName: needsName),
        ),
        const SizedBox(height: Spacing.l),
        SubmitButton(
          label: l10n.createAccount,
          onPressed: () => _submit(needsName: needsName),
        ),
        // A guest cannot sign in without first signing out.
        if (needsName) ...<Widget>[
          const SizedBox(height: Spacing.s),
          TextButton(
            onPressed: busy
                ? null
                : () => unawaited(context.push<void>(RoutePaths.login)),
            child: Text(l10n.haveAccount),
          ),
        ],
      ],
    );
  }
}
