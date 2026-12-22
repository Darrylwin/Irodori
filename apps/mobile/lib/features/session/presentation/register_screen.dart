import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/session_form.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:material_ui/material_ui.dart';

// ASSUMPTION: screen not designed yet.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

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
    // A guest keeps its nickname.
    final needsName = context.select(
      (SessionBloc bloc) => bloc.state.user == null,
    );
    return SessionPage(
      formKey: _form,
      title: l10n.createAccount,
      children: <Widget>[
        if (needsName) ...<Widget>[
          TextFormField(
            controller: _name,
            maxLength: 24,
            decoration: InputDecoration(labelText: l10n.displayNameLabel),
            validator: (value) => validateDisplayName(l10n, value),
          ),
          const SizedBox(height: 16),
        ],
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
          autofillHints: const <String>[AutofillHints.newPassword],
          decoration: InputDecoration(labelText: l10n.passwordLabel),
          validator: (value) {
            final length = (value ?? '').length;
            return length < 10 || length > 128 ? l10n.passwordInvalid : null;
          },
        ),
        const SizedBox(height: 24),
        SubmitButton(
          label: l10n.createAccount,
          onPressed: () => _submit(needsName: needsName),
        ),
      ],
    );
  }
}
