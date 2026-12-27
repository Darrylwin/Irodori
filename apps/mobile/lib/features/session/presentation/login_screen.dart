import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/password_field.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/session_form.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:material_ui/material_ui.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _submit() {
    if (_form.currentState?.validate() ?? false) {
      context.read<SessionBloc>().add(
        LoginRequested(email: _email.text.trim(), password: _password.text),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final busy = context.select((SessionBloc bloc) => bloc.state.busy);
    return SessionPage(
      formKey: _form,
      title: l10n.signIn,
      children: <Widget>[
        const Center(child: IrodoriLogo(size: 72)),
        const SizedBox(height: Spacing.m),
        Text(
          l10n.welcomeBack,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.headlineMedium,
        ),
        const SizedBox(height: Spacing.l),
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
          autofillHint: AutofillHints.password,
          validator: (value) =>
              (value ?? '').isEmpty ? l10n.passwordRequired : null,
          onSubmitted: _submit,
        ),
        const SizedBox(height: Spacing.l),
        SubmitButton(label: l10n.signIn, onPressed: _submit),
        const SizedBox(height: Spacing.s),
        TextButton(
          onPressed: busy
              ? null
              : () => unawaited(context.push<void>(RoutePaths.register)),
          child: Text(l10n.createAccount),
        ),
      ],
    );
  }
}
