import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  cursorCommandSchema,
  cursorMessageSchema,
  eventDtoSchema,
  joinAckSchema,
  joinCommandSchema,
  leaveAckSchema,
  leaveCommandSchema,
  paintAckSchema,
  paintCommandSchema,
  presenceMessageSchema,
  undoAckSchema,
  undoCommandSchema,
} from './realtime.schemas.js';

const fixtureSchema = z.object({
  commands: z.record(
    z.string(),
    z.object({ valid: z.array(z.unknown()), invalid: z.array(z.unknown()) }),
  ),
  acks: z.record(z.string(), z.array(z.unknown())),
  messages: z.record(z.string(), z.array(z.unknown())),
});

// Shared with the Dart client: both sides must agree on these exact cases.
const fixtures = fixtureSchema.parse(
  JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        '..',
        '..',
        '..',
        '..',
        'contracts',
        'fixtures',
        'realtime.json',
      ),
      'utf8',
    ),
  ),
);

const commandSchemas = {
  'room.join': joinCommandSchema,
  'cells.paint': paintCommandSchema,
  'action.undo': undoCommandSchema,
  'room.leave': leaveCommandSchema,
  'cursor.move': cursorCommandSchema,
};

const ackSchemas = {
  'room.join': joinAckSchema,
  'cells.paint': paintAckSchema,
  'action.undo': undoAckSchema,
  'room.leave': leaveAckSchema,
};

const messageSchemas = {
  evt: eventDtoSchema,
  presence: presenceMessageSchema,
  cursor: cursorMessageSchema,
};

const byName = (a: string, b: string) => a.localeCompare(b);

describe('realtime fixtures', () => {
  it('cover exactly the commands, acks and messages that have a schema', () => {
    expect(Object.keys(fixtures.commands).sort(byName)).toEqual(
      Object.keys(commandSchemas).sort(byName),
    );
    expect(Object.keys(fixtures.acks).sort(byName)).toEqual(
      Object.keys(ackSchemas).sort(byName),
    );
    expect(Object.keys(fixtures.messages).sort(byName)).toEqual(
      Object.keys(messageSchemas).sort(byName),
    );
  });

  describe.each(Object.entries(commandSchemas))(
    'command %s',
    (name, schema) => {
      const cases = fixtures.commands[name];

      it('accepts every valid example', () => {
        for (const example of cases?.valid ?? []) {
          expect(schema.safeParse(example).success).toBe(true);
        }
        expect(cases?.valid.length).toBeGreaterThan(0);
      });

      it('refuses every invalid example', () => {
        for (const example of cases?.invalid ?? []) {
          expect(schema.safeParse(example).success).toBe(false);
        }
        expect(cases?.invalid.length).toBeGreaterThan(0);
      });
    },
  );

  describe.each(Object.entries(ackSchemas))('ack of %s', (name, schema) => {
    it('accepts every example', () => {
      const examples = fixtures.acks[name] ?? [];
      expect(examples.length).toBeGreaterThan(0);
      for (const example of examples) {
        expect(schema.safeParse(example).success).toBe(true);
      }
    });
  });

  describe.each(Object.entries(messageSchemas))(
    'message %s',
    (name, schema) => {
      it('accepts every example', () => {
        const examples = fixtures.messages[name] ?? [];
        expect(examples.length).toBeGreaterThan(0);
        for (const example of examples) {
          expect(schema.safeParse(example).success).toBe(true);
        }
      });
    },
  );
});
