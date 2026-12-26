import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

const double _thumbnailSize = 56;

class MyRoomsCubit extends LoadCubit<RoomPage> {
  MyRoomsCubit(this._rooms, {required this.closed})
    : super(() => _rooms.mine(closed: closed));

  final RoomsRepository _rooms;
  final bool closed;

  Future<void> loadMore() async {
    final page = state.data;
    final cursor = page?.nextCursor;
    if (page == null || cursor == null) {
      return;
    }
    await update(() async {
      final next = await _rooms.mine(closed: closed, cursor: cursor);
      return RoomPage(
        items: <RoomSummary>[...page.items, ...next.items],
        nextCursor: next.nextCursor,
      );
    });
  }
}

class RoomTile extends StatelessWidget {
  const RoomTile({
    required this.room,
    this.thumbnail,
    this.actionLabel,
    this.onTap,
    super.key,
  });

  final RoomSummary room;

  /// Picture of the puzzle, provided by the app layer.
  final Widget? thumbnail;

  /// Adds a button doing the same as a tap on the card.
  final String? actionLabel;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final percent = (room.progress * 100).floor();
    final label = actionLabel;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(Spacing.m),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Row(
                spacing: Spacing.m,
                children: <Widget>[
                  ExcludeSemantics(
                    child: SizedBox.square(
                      dimension: _thumbnailSize,
                      child: Center(
                        child: thumbnail ?? const Icon(Icons.grid_view),
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: Spacing.xs,
                      children: <Widget>[
                        Text(room.puzzleTitle, style: text.titleMedium),
                        Text(
                          '$percent % · ${l10n.playerCount(room.memberCount)}',
                          style: text.bodySmall,
                        ),
                        ExcludeSemantics(
                          child: LinearProgressIndicator(value: room.progress),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (label != null) ...<Widget>[
                const SizedBox(height: Spacing.m),
                FilledButton(onPressed: onTap, child: Text(label)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
