import { toParticipantStatsDtos } from './room-result.mapper.js';

const row = (id: string, stats: unknown) => ({
  id,
  kind: 'HUMAN' as const,
  displayName: id,
  colorSlot: 0,
  stats: stats as never,
});

const done = { cellsPainted: 3, cellsCorrect: 2, actions: 1, undos: 0 };

describe('toParticipantStatsDtos', () => {
  it('maps every participant with the identity fields', () => {
    expect(toParticipantStatsDtos([row('p1', done)])).toEqual([
      {
        participantId: 'p1',
        displayName: 'p1',
        kind: 'HUMAN',
        colorSlot: 0,
        ...done,
      },
    ]);
  });

  it('is null while the summary of one participant is missing or malformed', () => {
    expect(
      toParticipantStatsDtos([row('p1', done), row('p2', null)]),
    ).toBeNull();
    expect(toParticipantStatsDtos([row('p1', { cellsPainted: 1 })])).toBeNull();
  });

  it('is an empty list for a room without participant', () => {
    expect(toParticipantStatsDtos([])).toEqual([]);
  });
});
