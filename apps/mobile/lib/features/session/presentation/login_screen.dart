import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/session_form.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

// ASSUMPTION: screen not designed yet.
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
    return SessionPage(
      formKey: _form,
      title: l10n.signIn,
      children: <Widget>[
        TextFormField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const <String>[AutofillHints.email],
          decoration: InputDecoration(labelText: l10n.emailLabel),
          validator: (value) => validateEmail(l10n, value),
        ),
        const SizedBox(height: 16),
        TextFormField(
          controller: _password,
          obscureText: true,
          autofillHints: const <String>[AutofillHints.password],
          decoration: InputDecoration(labelText: l10n.passwordLabel),
          validator: (value) =>
              (value ?? '').isEmpty ? l10n.passwordRequired : null,
          onFieldSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 24),
        SubmitButton(label: l10n.signIn, onPressed: _submit),
        TextButton(
          onPressed: () {
            unawaited(context.push<void>(RoutePaths.register));
          },
          child: Text(l10n.createAccount),
        ),
      ],
    );
  }
}
