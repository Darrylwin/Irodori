-- KEYS: 1 meta 2 grid 3 target 4 cellseq 5 stream 6 acts
-- ARGV: 1 participantId 2 nowMs 3 actKeyPrefix ("room:{ID}:act:<pid>:")
-- The gesture key is built from ARGV, so this script assumes a non-clustered Redis
local meta, grid, target, cellseq, stream, acts = KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6]
local pid, nowMs = ARGV[1], tonumber(ARGV[2])

if redis.call('HGET', meta, 'status') ~= 'ACTIVE' then return fail('ROOM_CLOSED') end
local actionId = redis.call('LPOP', acts)
if not actionId then return fail('NOTHING_TO_UNDO') end
local act = ARGV[3] .. actionId
local entries = redis.call('HGETALL', act)

local seq = redis.call('HINCRBY', meta, 'seq', 1)
local epoch = tonumber(redis.call('HGET', meta, 'epoch'))
local correct = tonumber(redis.call('HGET', meta, 'correct'))
local outCells, outPrev = {}, {}
for n = 1, #entries, 2 do
  local i = tonumber(entries[n])
  local firstPrev, lastSeq, firstSeq =
  string.match(entries[n + 1], '^(%d+):(%d+):(%d+)$')
  firstPrev, lastSeq, firstSeq = tonumber(firstPrev), tonumber(lastSeq), tonumber(firstSeq)
  if seqOf(cellseq, i) == lastSeq then -- nobody wrote on this cell since the gesture
    local curV = val(redis.call('GETRANGE', grid, i, i))
    if curV ~= firstPrev then
      local tgt = val(redis.call('GETRANGE', target, i, i))
      redis.call('SETRANGE', grid, i, chr(firstPrev))
      -- Give the cell back its pre-gesture ownership: an older gesture of the
      -- same player on this cell stays undoable (undo chain).
      redis.call('SETRANGE', cellseq, i * 4, be32(firstSeq))
      if curV == tgt then correct = correct - 1 end
      if firstPrev == tgt then correct = correct + 1 end
      outCells[#outCells + 1] = { i, firstPrev }
      outPrev[#outPrev + 1] = curV
    end
  end
end
redis.call('HSET', meta, 'correct', correct, 'lastActivityMs', nowMs)
redis.call('DEL', act)
local ev = cjson.encode({ seq = seq, epoch = epoch, type = 'ACTION_UNDONE', participantId = pid,
  actionId = actionId, occurredAt = nowMs, payload = { cells = outCells, prev = outPrev } })
ev = string.gsub(ev, '"cells":{}', '"cells":[]') -- cjson encodes an empty table as {}
ev = string.gsub(ev, '"prev":{}', '"prev":[]')
redis.call('XADD', stream, seq .. '-0', 'e', ev)
return cjson.encode({ ok = true, seq = seq, epoch = epoch, correct = correct,
  actionId = actionId, cells = outCells })
