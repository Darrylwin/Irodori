import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/rooms_list.dart';
import 'package:irodori/features/session/domain/user.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/confirm_dialog.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final MyRoomsCubit _active = MyRoomsCubit(
    context.read<RoomsRepository>(),
    closed: false,
  );
  late final MyRoomsCubit _closed = MyRoomsCubit(
    context.read<RoomsRepository>(),
    closed: true,
  );
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_active.load());
    unawaited(_closed.load());
  }

  @override
  void dispose() {
    unawaited(_active.close());
    unawaited(_closed.close());
    super.dispose();
  }

  Future<void> _open(String path) async {
    await context.push<void>(path);
    await _active.load();
    await _closed.load();
  }

  Future<void> _signOut({required bool guest}) async {
    final session = context.read<SessionBloc>();
    final l10n = AppLocalizations.of(context);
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

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final user = context.select((SessionBloc bloc) => bloc.state.user);
    final guest = user?.kind == UserKind.guest;
    return Scaffold(
      body: SafeArea(
        child: IndexedStack(
          index: _tab,
          children: <Widget>[
            _play(user?.displayName ?? '', guest: guest),
            _myRooms(),
            _settings(guest: guest),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (tab) => setState(() => _tab = tab),
        destinations: <Widget>[
          NavigationDestination(
            icon: const Icon(Icons.brush),
            label: l10n.tabPlay,
          ),
          NavigationDestination(
            icon: const Icon(Icons.grid_view),
            label: l10n.tabRooms,
          ),
          NavigationDestination(
            icon: const Icon(Icons.settings),
            label: l10n.tabSettings,
          ),
        ],
      ),
    );
  }

  Widget _play(String name, {required bool guest}) {
    final l10n = AppLocalizations.of(context);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: <Widget>[
        Text(
          l10n.greeting(name),
          style: Theme.of(context).textTheme.headlineMedium,
        ),
        const SizedBox(height: 24),
        FilledButton(
          onPressed: () => unawaited(_open(RoutePaths.puzzles)),
          child: Text(l10n.choosePuzzle),
        ),
        const SizedBox(height: 16),
        OutlinedButton(
          onPressed: () =>
              unawaited(_open(guest ? RoutePaths.register : RoutePaths.join)),
          child: Text(
            guest ? l10n.joinWithCodeNeedsAccount : l10n.joinWithCode,
          ),
        ),
        const SizedBox(height: 16),
        BlocBuilder<MyRoomsCubit, LoadState<RoomPage>>(
          bloc: _active,
          builder: (context, state) {
            final room = state.data?.items.firstOrNull;
            return room == null
                ? const SizedBox.shrink()
                : RoomTile(
                    room: room,
                    onTap: () => unawaited(_open(RoutePaths.room(room.id))),
                  );
          },
        ),
      ],
    );
  }

  Widget _myRooms() {
    final l10n = AppLocalizations.of(context);
    return DefaultTabController(
      length: 2,
      child: Column(
        children: <Widget>[
          TabBar(
            tabs: <Widget>[
              Tab(text: l10n.roomsOngoing),
              Tab(text: l10n.roomsFinished),
            ],
          ),
          Expanded(
            child: TabBarView(
              children: <Widget>[_roomList(_active), _roomList(_closed)],
            ),
          ),
        ],
      ),
    );
  }

  Widget _roomList(MyRoomsCubit cubit) {
    final l10n = AppLocalizations.of(context);
    return LoadConsumer<MyRoomsCubit, RoomPage>(
      bloc: cubit,
      onRetry: () => unawaited(cubit.load()),
      builder: (context, page, {required busy}) => RefreshIndicator(
        onRefresh: cubit.load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: <Widget>[
            if (page.items.isEmpty)
              Text(l10n.noRooms, textAlign: TextAlign.center),
            for (final room in page.items)
              RoomTile(
                room: room,
                onTap: () => unawaited(
                  _open(
                    cubit.closed
                        ? RoutePaths.result(room.id)
                        : RoutePaths.room(room.id),
                  ),
                ),
              ),
            if (page.nextCursor != null)
              TextButton(
                onPressed: busy ? null : () => unawaited(cubit.loadMore()),
                child: Text(l10n.loadMore),
              ),
          ],
        ),
      ),
    );
  }

  Widget _settings({required bool guest}) {
    final l10n = AppLocalizations.of(context);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: <Widget>[
        if (guest)
          FilledButton(
            onPressed: () => unawaited(_open(RoutePaths.register)),
            child: Text(l10n.createAccount),
          ),
        TextButton(
          onPressed: () => unawaited(_signOut(guest: guest)),
          child: Text(l10n.signOut),
        ),
      ],
    );
  }
}
