import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/app/settings/settings_tab.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/rooms_list.dart';
import 'package:irodori/features/session/domain/user.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/page_layout.dart';
import 'package:irodori/shared/design/pixel_image.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

typedef _Puzzles = Map<String, Puzzle>;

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
  // Only for the thumbnails: a failure leaves an icon in their place.
  late final LoadCubit<_Puzzles> _puzzles = LoadCubit<_Puzzles>(_fetchPuzzles);
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_active.load());
    unawaited(_closed.load());
    unawaited(_puzzles.load());
  }

  @override
  void dispose() {
    unawaited(_active.close());
    unawaited(_closed.close());
    unawaited(_puzzles.close());
    super.dispose();
  }

  Future<_Puzzles> _fetchPuzzles() async {
    final puzzles = await context.read<CatalogRepository>().puzzles();
    return <String, Puzzle>{for (final puzzle in puzzles) puzzle.id: puzzle};
  }

  Future<void> _open(String path) async {
    await context.push<void>(path);
    await _active.load();
    await _closed.load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final user = context.select((SessionBloc bloc) => bloc.state.user);
    final guest = user?.kind == UserKind.guest;
    return Scaffold(
      body: SafeArea(
        child: BlocBuilder<LoadCubit<_Puzzles>, LoadState<_Puzzles>>(
          bloc: _puzzles,
          builder: (context, state) {
            final puzzles = state.data ?? const <String, Puzzle>{};
            return IndexedStack(
              index: _tab,
              children: <Widget>[
                _play(user?.displayName ?? '', puzzles, guest: guest),
                _myRooms(puzzles),
                SettingsTab(
                  onCreateAccount: () => unawaited(_open(RoutePaths.register)),
                ),
              ],
            );
          },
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

  Widget? _thumbnail(Puzzle? puzzle) {
    if (puzzle == null) {
      return null;
    }
    // ASSUMPTION: the target picture, already shown by the puzzle picker.
    return PixelImage(
      width: puzzle.width,
      height: puzzle.height,
      cells: puzzle.target,
      palette: <int, Color>{
        for (final color in puzzle.palette)
          color.number: Color(0xFF000000 | color.rgb),
      },
    );
  }

  Widget _play(String name, _Puzzles puzzles, {required bool guest}) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    return ListView(
      padding: const EdgeInsets.all(Spacing.page),
      children: <Widget>[
        Text(l10n.greeting(name), style: text.headlineMedium),
        const SizedBox(height: Spacing.l),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(Spacing.page),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: Spacing.s,
              children: <Widget>[
                Text(l10n.newGame, style: text.titleLarge),
                Text(l10n.newGameHint),
                FilledButton(
                  onPressed: () => unawaited(_open(RoutePaths.puzzles)),
                  child: Text(l10n.choosePuzzle, textAlign: TextAlign.center),
                ),
              ],
            ),
          ),
        ),
        BlocBuilder<MyRoomsCubit, LoadState<RoomPage>>(
          bloc: _active,
          builder: (context, state) => _ongoing(state, puzzles),
        ),
        const SizedBox(height: Spacing.l),
        OutlinedButton(
          onPressed: () => unawaited(
            _open(guest ? RoutePaths.registerThenJoin : RoutePaths.join),
          ),
          child: Text(
            guest ? l10n.joinWithCodeNeedsAccount : l10n.joinWithCode,
            textAlign: TextAlign.center,
          ),
        ),
      ],
    );
  }

  /// Brings its own top space, so that nothing is left when there is no game.
  Widget _ongoing(LoadState<RoomPage> state, _Puzzles puzzles) {
    final l10n = AppLocalizations.of(context);
    final page = state.data;
    final failure = state.failure;
    final room = page?.items.firstOrNull;
    if (page != null && room == null) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.only(top: Spacing.l),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (room != null) ...<Widget>[
            SectionTitle(l10n.ongoingGame),
            RoomTile(
              room: room,
              thumbnail: _thumbnail(puzzles[room.puzzleId]),
              actionLabel: l10n.resume,
              onTap: () => unawaited(_open(RoutePaths.room(room.id))),
            ),
          ] else if (failure != null) ...<Widget>[
            Text(failureMessage(l10n, failure), textAlign: TextAlign.center),
            TextButton(
              onPressed: () => unawaited(_active.load()),
              child: Text(l10n.retry),
            ),
          ] else
            const Center(child: CircularProgressIndicator()),
        ],
      ),
    );
  }

  Widget _myRooms(_Puzzles puzzles) {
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
              children: <Widget>[
                _roomList(_active, puzzles),
                _roomList(_closed, puzzles),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _roomList(MyRoomsCubit cubit, _Puzzles puzzles) {
    final l10n = AppLocalizations.of(context);
    return LoadConsumer<MyRoomsCubit, RoomPage>(
      bloc: cubit,
      onRetry: () => unawaited(cubit.load()),
      builder: (context, page, {required busy}) => RefreshIndicator(
        onRefresh: cubit.load,
        child: page.items.isEmpty
            ? CustomScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: <Widget>[
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: StateMessage(
                      icon: Icons.grid_view,
                      message: cubit.closed
                          ? l10n.noRooms
                          : '${l10n.noRooms}\n\n${l10n.finishedRoomsHint}',
                    ),
                  ),
                ],
              )
            : ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(Spacing.page),
                children: <Widget>[
                  for (final room in page.items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: Spacing.s),
                      child: RoomTile(
                        room: room,
                        thumbnail: _thumbnail(puzzles[room.puzzleId]),
                        onTap: () => unawaited(
                          _open(
                            cubit.closed
                                ? RoutePaths.result(room.id)
                                : RoutePaths.room(room.id),
                          ),
                        ),
                      ),
                    ),
                  if (page.nextCursor != null)
                    TextButton(
                      onPressed: busy
                          ? null
                          : () => unawaited(cubit.loadMore()),
                      child: Text(l10n.loadMore),
                    ),
                  if (!cubit.closed) ...<Widget>[
                    const SizedBox(height: Spacing.s),
                    Text(
                      l10n.finishedRoomsHint,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ],
              ),
      ),
    );
  }
}
