import { parseStoredEvent, type StoredEvent } from '../../protocol/events.js';

/**
 * Reads one entry of the event stream: `[id, [field, value, ...]]`, the event
 * being the JSON text of the field "e". The id must be `<seq>-0`.
 */
export function parseStreamEntry(entry: [string, string[]]): StoredEvent {
  const [id, fields] = entry;
  let text: string | undefined;
  for (let n = 0; n + 1 < fields.length; n += 2) {
    if (fields[n] === 'e') text = fields[n + 1];
  }
  if (text === undefined) {
    throw new Error(`The stream entry ${id} has no event field`);
  }
  const json: unknown = JSON.parse(text);
  const event = parseStoredEvent(json);
  if (id !== `${event.seq}-0`) {
    throw new Error(`The stream entry ${id} holds the event ${event.seq}`);
  }
  return event;
}
