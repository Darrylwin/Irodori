-- Shared helpers, prepended to every script at load time (Redis has no require).
local ALPHA = '0123456789abcdefghijklmnopqrstuvwxyz'
local function val(ch) return string.find(ALPHA, ch, 1, true) - 1 end
local function chr(v) return string.sub(ALPHA, v + 1, v + 1) end
local function fail(code) return cjson.encode({ ok = false, code = code }) end
local function be32(n)
  return string.char(math.floor(n / 16777216) % 256, math.floor(n / 65536) % 256,
  math.floor(n / 256) % 256, n % 256)
end
-- Sequence number of the last write on a cell, 0 if never written.
local function seqOf(cellseq, i)
  local raw = redis.call('GETRANGE', cellseq, i * 4, i * 4 + 3)
  if #raw < 4 then return 0 end
  local b1, b2, b3, b4 = string.byte(raw, 1, 4)
  return ((b1 * 256 + b2) * 256 + b3) * 256 + b4
end
