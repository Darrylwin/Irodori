import 'dart:math' show max;

import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// Space between the edge of an icon button and its icon.
const double _iconInset = 12;

/// Title above a group of related content.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: Spacing.s),
      child: Semantics(
        header: true,
        child: Text(text, style: Theme.of(context).textTheme.titleMedium),
      ),
    );
  }
}

/// Related rows in one card, separated by a line.
class GroupCard extends StatelessWidget {
  const GroupCard({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          for (final (index, child) in children.indexed) ...<Widget>[
            if (index > 0) const Divider(height: 1),
            child,
          ],
        ],
      ),
    );
  }
}

/// Main actions of a screen, kept at the bottom above the system bars.
class BottomActions extends StatelessWidget {
  const BottomActions({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          Spacing.page,
          Spacing.s,
          Spacing.page,
          Spacing.page,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: Spacing.s,
          children: children,
        ),
      ),
    );
  }
}

/// Scrollable content followed by the actions that leave or remove something.
/// They sit at the bottom while the content is short, and scroll with it when
/// it is long. [destructive] is set apart by a line.
class EndActionsView extends StatelessWidget {
  const EndActionsView({
    required this.padding,
    required this.children,
    required this.action,
    this.destructive,
    super.key,
  });

  /// Margin around the whole view. The actions always keep the page margin on
  /// their sides, even when the content is full width.
  final EdgeInsets padding;
  final List<Widget> children;
  final Widget action;
  final Widget? destructive;

  @override
  Widget build(BuildContext context) {
    final last = destructive;
    return CustomScrollView(
      slivers: <Widget>[
        SliverPadding(
          padding: padding.copyWith(bottom: 0),
          sliver: SliverList.list(children: children),
        ),
        SliverFillRemaining(
          hasScrollBody: false,
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              Spacing.page,
              Spacing.xl,
              Spacing.page,
              padding.bottom,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.end,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                action,
                if (last != null) ...<Widget>[
                  const SizedBox(height: Spacing.m),
                  const Divider(height: 1),
                  const SizedBox(height: Spacing.m),
                  last,
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Title of a sheet. The icons of [actions] end on the page margin.
class SheetHeader extends StatelessWidget {
  const SheetHeader({required this.title, required this.actions, super.key});

  final String title;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(
        left: Spacing.page,
        right: Spacing.page - _iconInset,
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Semantics(
              header: true,
              child: Text(title, style: Theme.of(context).textTheme.titleLarge),
            ),
          ),
          ...actions,
        ],
      ),
    );
  }
}

/// Padding of the scrolling content of a sheet: its end stays above the
/// keyboard or the system bar.
EdgeInsets sheetPadding(BuildContext context) {
  final bottom = max(
    MediaQuery.viewInsetsOf(context).bottom,
    MediaQuery.viewPaddingOf(context).bottom,
  );
  return EdgeInsets.fromLTRB(
    Spacing.page,
    Spacing.s,
    Spacing.page,
    Spacing.page + bottom,
  );
}

/// Style of a text button that removes or ends something.
ButtonStyle destructiveStyle(BuildContext context) =>
    TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error);
