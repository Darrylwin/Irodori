-- KEYS: 1 meta 2 grid 3 target 4 cellseq 5 stream 6 acts 7 act 8 last 9 op
-- ARGV: 1 participantId 2 actionId 3 nowMs 4 cellsJson 5 undoStackSize 6 ledgerTtlS 7 opTtlS
-- Gesture ledger entry per cell: "firstPrev:lastSeq:firstSeq"
--   firstPrev: value before the first write of the gesture
--   lastSeq:   seq of the last write of the gesture on this cell
--   firstSeq:  cellseq before the first write of the gesture (restored by undo,
--              so that an older gesture of the same player stays undoable)
-- Command deduplication: the op key remembers the result of a command that was
-- executed ("<seq>", or "0" when every cell was a no-op). Rejections never write it,
-- so a corrected command can be sent again with the same opId.
local meta, grid, target, cellseq, stream, acts, act, last, op =
KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6], KEYS[7], KEYS[8], KEYS[9]
local pid, actionId, nowMs = ARGV[1], ARGV[2], tonumber(ARGV[3])
local opTtl = tonumber(ARGV[7])

-- A command that already ran answers with its remembered seq and changes nothing.
local remembered = redis.call('GET', op)
if remembered then
  local rememberedSeq = tonumber(remembered)
  if rememberedSeq == 0 then rememberedSeq = cjson.null end
  return cjson.encode({ ok = true, duplicate = true, seq = rememberedSeq })
end

local cells = cjson.decode(ARGV[4])

if redis.call('HGET', meta, 'status') ~= 'ACTIVE' then return fail('ROOM_CLOSED') end
if #cells == 0 then return fail('VALIDATION_FAILED') end
local colorCount = tonumber(redis.call('HGET', meta, 'colorCount'))
local total = tonumber(redis.call('HGET', meta, 'width')) * tonumber(redis.call('HGET', meta, 'height'))

-- 1. Validate EVERYTHING before writing anything.
local order, finalValue = {}, {}
for _, cell in ipairs(cells) do
  local i, c = cell[1], cell[2]
  if type(i) ~= 'number' or type(c) ~= 'number'
  or i < 0 or i >= total or i ~= math.floor(i)
  or c < 0 or c > colorCount or c ~= math.floor(c) then
    return fail('VALIDATION_FAILED')
  end
  if finalValue[i] == nil then order[#order + 1] = i end
  finalValue[i] = c -- duplicates: the last one wins
end
local changed = {}
for _, i in ipairs(order) do
  local tgt = val(redis.call('GETRANGE', target, i, i))
  if tgt == 0 then return fail('CELL_NOT_PAINTABLE') end
  local cur = val(redis.call('GETRANGE', grid, i, i))
  if cur ~= finalValue[i] then changed[#changed + 1] = { i, finalValue[i], cur, tgt } end
end
if #changed == 0 then
  redis.call('SET', op, '0', 'EX', opTtl)
  return cjson.encode({ ok = true, seq = cjson.null })
end

-- 2. Write.
local isNewAction = redis.call('EXISTS', act) == 0
local seq = redis.call('HINCRBY', meta, 'seq', 1)
local epoch = tonumber(redis.call('HGET', meta, 'epoch'))
local correct = tonumber(redis.call('HGET', meta, 'correct'))
local seqBytes = be32(seq)
local outCells, outPrev = {}, {}
for _, ch in ipairs(changed) do
  local i, c, p, tgt = ch[1], ch[2], ch[3], ch[4]
  local seqBefore = seqOf(cellseq, i)
  redis.call('SETRANGE', grid, i, chr(c))
  redis.call('SETRANGE', cellseq, i * 4, seqBytes)
  if p == tgt then correct = correct - 1 end
  if c == tgt then correct = correct + 1 end
  local entry = redis.call('HGET', act, i)
  local firstPrev, firstSeq = p, seqBefore
  if entry then
    firstPrev, firstSeq = string.match(entry, '^(%d+):%d+:(%d+)$')
  end
  redis.call('HSET', act, i, firstPrev .. ':' .. seq .. ':' .. firstSeq)
  outCells[#outCells + 1] = { i, c }
  outPrev[#outPrev + 1] = p
end
redis.call('HSET', meta, 'correct', correct, 'lastActivityMs', nowMs)
redis.call('SET', last, changed[#changed][1])
if isNewAction then
  redis.call('LPUSH', acts, actionId)
  redis.call('LTRIM', acts, 0, tonumber(ARGV[5]) - 1)
end
redis.call('EXPIRE', act, tonumber(ARGV[6]))
redis.call('EXPIRE', acts, tonumber(ARGV[6]))
redis.call('SET', op, tostring(seq), 'EX', opTtl)

local ev = cjson.encode({ seq = seq, epoch = epoch, type = 'CELLS_PAINTED', participantId = pid,
  actionId = actionId, occurredAt = nowMs, payload = { cells = outCells, prev = outPrev } })
redis.call('XADD', stream, seq .. '-0', 'e', ev)
return cjson.encode({ ok = true, seq = seq, epoch = epoch, correct = correct, cells = outCells })
