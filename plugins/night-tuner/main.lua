-- Shown in the web UI, at most 8. Labels are up to 32 bytes and identify the saved value.
local MODE = forge.setting("Day mode", "balanced", {"performance", "balanced", "efficiency"})
local MAX_MHZ = forge.setting("Highest MHz by day", 525, 430, 610)
local HOT = forge.setting("Slow down above °C", 60, 50, 68)
local NIGHT_FROM = forge.setting("Night starts at hour", 22, 0, 23)
local NIGHT_TO = forge.setting("Night ends at hour", 7, 0, 23) -- same hour as the start: no night
local NIGHT_MHZ = forge.setting("Highest MHz at night", 300, 150, 430)
local NIGHT_FAN = forge.setting("Fan % at night", 30, 20, 100)
local MAX_ERRORS = forge.setting("Highest error rate %", 2, 0.5, 10) -- hashes the ASICs got wrong

local MV_STEP = 25               -- voltage reduction per trial, down to 1000 mV
local KEEP = 0.98                -- balanced: retain this fraction of peak GH/s
local DAY_UP = HOT - 4           -- climb below this ASIC temperature (C)
local WAIT = 5                   -- settling minutes before sampling
local SAMPLES = 3                -- minute readings per average
local EXPECTED = 4.08            -- GH/s per applied MHz
local MIN_RATIO = 0.94           -- minimum fraction of expected hashrate
local BLOCK = 60                 -- minutes before retrying a failed step
local RETEST = 240               -- minutes to keep a lower efficiency winner
local NIGHT_MIN = 150            -- minimum night MHz
local NIGHT_STEP = 50            -- MHz per minute
local NIGHT_UP = HOT - 5         -- speed up at night below this temperature (C)
local NIGHT_MV = 1000            -- night core voltage in mV
local STEPS = {                  -- MHz and starting mV, before undervolting
  {430, 1000}, {445, 1050}, {460, 1050}, {475, 1100}, {490, 1100},
  {505, 1150}, {515, 1150}, {525, 1150}, {570, 1175}, {610, 1200},
}

local minute, hold = 0, 0
local step, testing, peak
local best, blocked = {}, {}
local ready, hashes, watts, errs, count
local measured = ""              -- latest averages, added to the log
local night, fan, nightLimit, mhz, mv

local function is_night()
  local t = forge.time()
  if not t then return false end
  if NIGHT_FROM > NIGHT_TO then return t.hour >= NIGHT_FROM or t.hour < NIGHT_TO end
  return t.hour >= NIGHT_FROM and t.hour < NIGHT_TO
end

local function apply(freq, volts, reason, fanChange)
  local oldMHz, oldMV = mhz, mv
  if freq ~= mhz or volts ~= mv then
    mhz, mv = forge.tune(freq, volts)
  end
  ready, hashes, watts, errs, count = minute + WAIT, 0, 0, 0, 0
  if mhz == oldMHz and mv == oldMV and not fanChange then return end
  local mode = night and "Night" or "Day"
  forge.log(mode .. ": " .. mhz .. " MHz, " .. mv .. " mV" .. (fanChange or "") ..
            " (" .. reason .. measured .. ")")
end

-- Only keep the winning measured pair at each speed, never an untested trial.
local function restore(i, reason, fanChange)
  step, testing = i, false
  local b = best[i]
  apply(b.freq, b.volts, reason, fanChange)
end

local function backoff(reason)
  local first = minute >= (blocked[step] or 0)
  blocked[step] = minute + BLOCK
  best[step], hold = nil, 0
  if step > 1 then
    restore(step - 1, reason .. mhz)
  else
    ready = nil -- no slower day step
    if first then forge.log("Day: " .. reason .. mhz .. " MHz, no slower step" .. measured) end
  end
end

local function trial(i, fanChange)
  step, testing, peak = i, true, 0
  apply(STEPS[i][1], STEPS[i][2], "test speed", fanChange)
end

local function advance(temp)
  local nextStep = STEPS[step + 1]
  if nextStep and nextStep[1] <= MAX_MHZ and temp < DAY_UP
      and minute >= (blocked[step + 1] or 0) then
    trial(step + 1)
    return
  end
  if MODE ~= "efficiency" then return end
  local winner = step
  for i = 1, step - 1 do
    if best[i].cost < best[winner].cost then winner = i end
  end
  if winner == step then return end
  for i = winner + 1, step do best[i] = nil end
  hold = minute + RETEST
  restore(winner, "lowest J/TH")
end

local function judge(rate, cost, temp, errors)
  local b, lower = best[step], best[step - 1]
  local bad = errors and errors > MAX_ERRORS
  if bad or rate < mhz * EXPECTED * MIN_RATIO or (lower and rate <= lower.rate)
      or (lower and mhz <= lower.freq) then
    if testing and b then
      restore(step, bad and "too many errors" or "undervolt failed")
    else
      backoff(bad and "too many errors at " or "low output at ")
    end
    return
  end
  if not testing then
    best[step] = {freq=mhz, volts=mv, rate=rate, cost=cost}
    if minute >= hold then advance(temp) end
    return
  end

  peak = math.max(peak, rate)
  if not b or (MODE == "performance" and rate > b.rate)
      or (MODE == "efficiency" and cost < b.cost)
      or (MODE == "balanced" and rate >= peak * KEEP) then
    best[step] = {freq=mhz, volts=mv, rate=rate, cost=cost}
  end
  if mv > 1000 and (MODE ~= "balanced" or rate >= peak * KEEP) then
    apply(mhz, math.max(1000, mv - MV_STEP), "test lower voltage")
  elseif best[step].volts ~= mv then
    restore(step, "best voltage")
  else
    testing = false
    advance(temp)
  end
end

local function day(s, fanChange)
  if not s.temp or s.temp <= 0 or not s.hashrate or s.hashrate <= 0 then
    ready = nil
    if fanChange then forge.log("Day: owner's fan (morning)") end
    return
  end
  if not step then
    if #best > 0 then restore(#best, "resume", fanChange)
    elseif MAX_MHZ >= STEPS[1][1] then trial(1, fanChange) end
    return
  end
  if s.temp > HOT then backoff("too hot at "); return end
  if MODE == "efficiency" and (not s.power or s.power <= 0) then ready = nil; return end
  if not ready then ready, hashes, watts, errs, count = minute + WAIT, 0, 0, 0, 0 end
  if minute < ready or minute < (blocked[step] or 0) then return end
  hashes, watts, count = hashes + s.hashrate, watts + (s.power or 0), count + 1
  errs = errs + (s.error_rate or 0)
  if count < SAMPLES then return end
  local rate, cost = hashes / count, 1000 * watts / hashes -- GH/s and J/TH
  local errors = s.error_rate and errs / count -- nil on older firmware
  hashes, watts, errs, count = 0, 0, 0, 0
  measured = string.format("; %.0f GH/s", rate)
  if errors then measured = measured .. string.format(", %.2f%% errors", errors) end
  judge(rate, cost, s.temp, errors)
  measured = ""
end

local function update()
  minute = minute + 1
  local s = forge.stats()
  if not mhz then mhz, mv = s.frequency, s.voltage end
  local wanted = is_night()
  local fanChange
  if wanted ~= night then
    night = wanted
    if night then
      step = nil
      if s.fan ~= NIGHT_FAN then
        fan = forge.fan(NIGHT_FAN)
        if fan ~= s.fan then fanChange = ", fan " .. fan .. "%" end
      end
      apply(NIGHT_MHZ, NIGHT_MV, "night start", fanChange)
      nightLimit = mhz
      return
    elseif fan then
      local restored = forge.fan()
      fan = nil
      if restored ~= s.fan then fanChange = ", owner's fan" end
    end
  end
  if not night then
    day(s, fanChange)
  elseif s.temp and s.temp > HOT and mhz > NIGHT_MIN then
    apply(math.max(NIGHT_MIN, mhz - NIGHT_STEP), NIGHT_MV, "too hot")
  elseif s.error_rate and s.error_rate > MAX_ERRORS and minute >= ready and mhz > NIGHT_MIN then
    apply(math.max(NIGHT_MIN, mhz - NIGHT_STEP), NIGHT_MV,
          string.format("%.2f%% errors", s.error_rate))
    nightLimit = mhz -- stay below the speed that failed tonight
  elseif s.temp and s.temp > 0 and s.temp < NIGHT_UP and mhz < nightLimit then
    apply(math.min(nightLimit, mhz + NIGHT_STEP), NIGHT_MV, "cooled down")
  end
end

update()
forge.every(60, update)
