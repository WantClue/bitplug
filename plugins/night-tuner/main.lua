-- Change these to your taste
local TARGET = 60                -- hottest ASIC by day, degrees C
local NIGHT_FROM, NIGHT_TO = 22, 7 -- hours, local time
local NIGHT_MHZ, NIGHT_MV, NIGHT_FAN = 300, 1000, 30

-- From slow to fast. Every frequency needs enough voltage to run cleanly.
local STEPS = {
  {430, 1000}, {460, 1050}, {490, 1100}, {525, 1150}, {570, 1175}, {610, 1200},
}

local step = 1
local mode

local function is_night()
  local t = forge.time() -- nil until the clock is set
  if not t then return false end
  if NIGHT_FROM > NIGHT_TO then return t.hour >= NIGHT_FROM or t.hour < NIGHT_TO end
  return t.hour >= NIGHT_FROM and t.hour < NIGHT_TO
end

local function apply_step()
  local mhz, mv = forge.tune(STEPS[step][1], STEPS[step][2])
  forge.log("Day: " .. mhz .. " MHz, " .. mv .. " mV")
end

local function update()
  local wanted = is_night() and "night" or "day"
  if wanted ~= mode then
    mode = wanted
    if mode == "night" then
      forge.tune(NIGHT_MHZ, NIGHT_MV)
      forge.fan(NIGHT_FAN)
      forge.log("Night: " .. NIGHT_MHZ .. " MHz, fan " .. NIGHT_FAN .. "%")
    else
      forge.fan() -- back to the fan setting of the miner
      apply_step()
    end
    return
  end
  if mode == "night" then return end

  local temp = forge.stats().temp
  if temp <= 0 then return end -- not mining, or no reading
  if temp > TARGET and step > 1 then
    step = step - 1
    apply_step()
  elseif temp < TARGET - 4 and step < #STEPS then
    step = step + 1
    apply_step()
  end
end

update()
forge.every(60, update) -- gives the temperature time to settle
