-- KEYS: 1 meta 2 stream
-- ARGV: 1 type 2 participantId ('' = none) 3 payloadJson 4 nowMs 5 newStatus ('' = unchanged)
local meta, stream = KEYS[1], KEYS[2]
if redis.call('HGET', meta, 'status') ~= 'ACTIVE' then return fail('ROOM_CLOSED') end
local payload = cjson.decode(ARGV[3])
if ARGV[5] ~= '' then
  redis.call('HSET', meta, 'status', ARGV[5])
  payload.correctCells = tonumber(redis.call('HGET', meta, 'correct'))
  payload.paintableCells = tonumber(redis.call('HGET', meta, 'paintable'))
end
local seq = redis.call('HINCRBY', meta, 'seq', 1)
local epoch = tonumber(redis.call('HGET', meta, 'epoch'))
local pidv = cjson.null
if ARGV[2] ~= '' then pidv = ARGV[2] end
local ev = cjson.encode({ seq = seq, epoch = epoch, type = ARGV[1], participantId = pidv,
  actionId = cjson.null, occurredAt = tonumber(ARGV[4]), payload = payload })
redis.call('XADD', stream, seq .. '-0', 'e', ev)
return cjson.encode({ ok = true, seq = seq, epoch = epoch, payload = payload })
