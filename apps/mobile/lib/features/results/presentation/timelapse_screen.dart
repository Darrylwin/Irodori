import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/results/domain/timelapse_grid.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/page_layout.dart';
import 'package:irodori/shared/design/pixel_image.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

// ASSUMPTION: every game is replayed in 20 seconds, not in real time.
const Duration _duration = Duration(seconds: 20);

typedef _Replay = ({Puzzle puzzle, List<Map<int, int>> steps});

class TimelapseScreen extends StatefulWidget {
  const TimelapseScreen({required this.roomId, super.key});

  final String roomId;

  @override
  State<TimelapseScreen> createState() => _TimelapseScreenState();
}

class _TimelapseScreenState extends State<TimelapseScreen> {
  late final LoadCubit<_Replay> _replay = LoadCubit<_Replay>(_fetch);

  @override
  void initState() {
    super.initState();
    unawaited(_replay.load());
  }

  @override
  void dispose() {
    unawaited(_replay.close());
    super.dispose();
  }

  Future<_Replay> _fetch() async {
    final catalog = context.read<CatalogRepository>();
    final rooms = context.read<RoomsRepository>();
    final result = await rooms.result(widget.roomId);
    final puzzle = await catalog.puzzle(result.puzzleId);
    return (puzzle: puzzle, steps: await rooms.timelapse(widget.roomId));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: LoadConsumer<LoadCubit<_Replay>, _Replay>(
          bloc: _replay,
          onRetry: () => unawaited(_replay.load()),
          builder: (context, replay, {required busy}) => replay.steps.isEmpty
              ? StateMessage(
                  icon: Icons.movie_outlined,
                  message: l10n.timelapseEmpty,
                )
              : _Player(puzzle: replay.puzzle, steps: replay.steps),
        ),
      ),
    );
  }
}

class _Player extends StatefulWidget {
  const _Player({required this.puzzle, required this.steps});

  final Puzzle puzzle;
  final List<Map<int, int>> steps;

  @override
  State<_Player> createState() => _PlayerState();
}

class _PlayerState extends State<_Player> with SingleTickerProviderStateMixin {
  late final AnimationController _clock = AnimationController(
    vsync: this,
    duration: _duration,
    // The system setting must not turn the replay into a flash.
    animationBehavior: AnimationBehavior.preserve,
  );
  late final TimelapseGrid _grid = TimelapseGrid(
    widget.steps,
    widget.puzzle.width * widget.puzzle.height,
  );
  bool _started = false;

  @override
  void initState() {
    super.initState();
    _clock.addStatusListener((_) => setState(() {}));
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_started) {
      _started = true;
      // With reduced motion, the replay waits for the player.
      if (!MediaQuery.disableAnimationsOf(context)) {
        unawaited(_clock.forward());
      }
    }
  }

  @override
  void dispose() {
    _clock.dispose();
    super.dispose();
  }

  void _toggle() {
    setState(() {
      if (_clock.isAnimating) {
        _clock.stop();
      } else {
        unawaited(
          _clock.forward(from: _clock.isCompleted ? 0.0 : _clock.value),
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      children: <Widget>[
        Expanded(child: _picture(context)),
        BottomActions(
          children: <Widget>[
            AnimatedBuilder(
              animation: _clock,
              builder: (context, _) => Column(
                spacing: Spacing.s,
                children: <Widget>[
                  Slider(
                    value: _clock.value,
                    semanticFormatterCallback: _time,
                    onChanged: (value) => setState(() {
                      _clock
                        ..stop()
                        ..value = value;
                    }),
                  ),
                  Text('${_time(_clock.value)} / ${_time(1)}'),
                ],
              ),
            ),
            Center(
              child: IconButton.filled(
                tooltip: _clock.isAnimating ? l10n.pause : l10n.play,
                iconSize: Spacing.xl,
                icon: Icon(_clock.isAnimating ? Icons.pause : Icons.play_arrow),
                onPressed: _toggle,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _picture(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final puzzle = widget.puzzle;
    final palette = <int, Color>{
      for (final color in puzzle.palette)
        color.number: Color(0xFF000000 | color.rgb),
    };
    return ListView(
      padding: const EdgeInsets.all(Spacing.page),
      children: <Widget>[
        Text(
          l10n.timelapseTitle(puzzle.title),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const SizedBox(height: Spacing.l),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 320),
            child: Semantics(
              image: true,
              label: puzzle.title,
              child: AnimatedBuilder(
                animation: _clock,
                builder: (context, _) => PixelImage(
                  width: puzzle.width,
                  height: puzzle.height,
                  cells: _grid.at((_clock.value * widget.steps.length).floor()),
                  palette: palette,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  String _time(double progress) {
    final seconds = (progress * _duration.inSeconds).floor();
    return '${seconds ~/ 60}:${'${seconds % 60}'.padLeft(2, '0')}';
  }
}
