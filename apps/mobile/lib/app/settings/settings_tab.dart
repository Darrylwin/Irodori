import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/app/settings/locale_cubit.dart';
import 'package:irodori/features/session/domain/user.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/confirm_dialog.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:material_ui/material_ui.dart';

const String _systemLanguage = 'system';

/// Profile, language and account. It lives in the app layer because it joins
/// the session and the application settings.
class SettingsTab extends StatelessWidget {
  const SettingsTab({required this.onCreateAccount, super.key});

  final VoidCallback onCreateAccount;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final session = context.watch<SessionBloc>().state;
    final locale = context.watch<LocaleCubit>().state;
    final user = session.user;
    final busy = session.busy;
    final guest = user?.kind == UserKind.guest;
    final email = user?.email;
    return BlocListener<SessionBloc, SessionState>(
      listenWhen: (previous, current) => previous.failure != current.failure,
      listener: (context, state) {
        final failure = state.failure;
        if (failure != null && (ModalRoute.of(context)?.isCurrent ?? false)) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(failureMessage(l10n, failure))),
          );
        }
      },
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(Spacing.l),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(l10n.profile, style: text.titleLarge),
            ListTile(
              title: Text(l10n.displayNameLabel),
              subtitle: Text(user?.displayName ?? ''),
              trailing: const Icon(Icons.chevron_right),
              onTap: busy
                  ? null
                  : () => unawaited(_rename(context, user?.displayName ?? '')),
            ),
            if (email != null)
              ListTile(title: Text(l10n.emailLabel), subtitle: Text(email)),
            if (guest)
              ListTile(
                title: Text(l10n.createAccount),
                trailing: const Icon(Icons.chevron_right),
                onTap: busy ? null : onCreateAccount,
              ),
            const SizedBox(height: Spacing.l),
            Text(l10n.application, style: text.titleLarge),
            ListTile(
              title: Text(l10n.language),
              subtitle: Text(switch (locale?.languageCode) {
                'fr' => l10n.languageFrench,
                'en' => l10n.languageEnglish,
                _ => l10n.languageSystem,
              }),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => unawaited(
                _chooseLanguage(
                  context,
                  locale?.languageCode ?? _systemLanguage,
                ),
              ),
            ),
            ListTile(
              title: Text(l10n.licenses),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => showLicensePage(
                context: context,
                applicationName: l10n.appName,
              ),
            ),
            const SizedBox(height: Spacing.l),
            OutlinedButton(
              onPressed: busy
                  ? null
                  : () => unawaited(_signOut(context, guest: guest)),
              child: Text(l10n.signOut),
            ),
            const SizedBox(height: Spacing.s),
            TextButton(
              style: TextButton.styleFrom(
                foregroundColor: Theme.of(context).colorScheme.error,
              ),
              onPressed: busy ? null : () => unawaited(_delete(context)),
              child: Text(l10n.deleteAccount),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _rename(BuildContext context, String current) async {
    final session = context.read<SessionBloc>();
    final name = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _NameSheet(current: current),
    );
    if (name != null && name != current) {
      session.add(RenameRequested(name));
    }
  }

  Future<void> _chooseLanguage(BuildContext context, String current) async {
    final l10n = AppLocalizations.of(context);
    final locale = context.read<LocaleCubit>();
    final languages = <String, String>{
      _systemLanguage: l10n.languageSystem,
      'fr': l10n.languageFrench,
      'en': l10n.languageEnglish,
    };
    final chosen = await showModalBottomSheet<String>(
      context: context,
      builder: (sheet) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              for (final entry in languages.entries)
                ListTile(
                  title: Text(entry.value),
                  selected: entry.key == current,
                  trailing: entry.key == current
                      ? const Icon(Icons.check)
                      : null,
                  onTap: () => Navigator.of(sheet).pop(entry.key),
                ),
            ],
          ),
        ),
      ),
    );
    if (chosen != null) {
      await locale.choose(chosen == _systemLanguage ? null : chosen);
    }
  }

  Future<void> _signOut(BuildContext context, {required bool guest}) async {
    final l10n = AppLocalizations.of(context);
    final session = context.read<SessionBloc>();
    if (guest) {
      final confirmed = await confirmAction(
        context,
        message: l10n.guestSignOutWarning,
        actionLabel: l10n.signOut,
      );
      if (!confirmed) {
        return;
      }
    }
    session.add(const LogoutRequested());
  }

  Future<void> _delete(BuildContext context) async {
    final l10n = AppLocalizations.of(context);
    final session = context.read<SessionBloc>();
    final confirmed = await confirmAction(
      context,
      message: l10n.deleteAccountConfirm,
      actionLabel: l10n.deleteAccount,
    );
    if (confirmed) {
      session.add(const DeleteAccountRequested());
    }
  }
}

class _NameSheet extends StatefulWidget {
  const _NameSheet({required this.current});

  final String current;

  @override
  State<_NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends State<_NameSheet> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  late final TextEditingController _name = TextEditingController(
    text: widget.current,
  );

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _save() {
    if (_form.currentState?.validate() ?? false) {
      Navigator.of(context).pop(_name.text.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return SingleChildScrollView(
      // Stays above the keyboard.
      padding: EdgeInsets.fromLTRB(
        Spacing.l,
        0,
        Spacing.l,
        Spacing.l + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            TextFormField(
              controller: _name,
              autofocus: true,
              maxLength: 24,
              decoration: InputDecoration(
                labelText: l10n.displayNameLabel,
                errorMaxLines: 3,
              ),
              validator: (value) => validateDisplayName(l10n, value),
              onFieldSubmitted: (_) => _save(),
            ),
            const SizedBox(height: Spacing.s),
            FilledButton(onPressed: _save, child: Text(l10n.save)),
          ],
        ),
      ),
    );
  }
}
