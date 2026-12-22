import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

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
  const RoomTile({required this.room, this.onTap, super.key});

  final RoomSummary room;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final percent = (room.progress * 100).floor();
    return Card(
      child: ListTile(
        title: Text(room.puzzleTitle),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text('$percent % · ${l10n.playerCount(room.memberCount)}'),
            const SizedBox(height: 4),
            LinearProgressIndicator(value: room.progress),
          ],
        ),
        onTap: onTap,
      ),
    );
  }
}
