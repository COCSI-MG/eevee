import type { Queue } from "bullmq";
import type { ExecutionState, ExecutionRecord } from "@cocsi-mg/eevee-platform-runtime";
const registered = new WeakSet<object>();
const RESERVE = "eeveePlatformReserveV1";
const TRANSITION = "eeveePlatformTransitionV1";
export function createRedisExecutionState(
  redis: Awaited<Queue["client"]>,
): ExecutionState {
  if (!registered.has(redis)) {
    redis.defineCommand(RESERVE, {
      numberOfKeys: 1,
      lua: "return redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2],'NX')",
    });
    redis.defineCommand(TRANSITION, {
      numberOfKeys: 1,
      lua: `local v=redis.call('GET',KEYS[1]); if not v then return false end; local r=cjson.decode(v); local a=cjson.decode(ARGV[1]); local ok=false; for _,s in ipairs(a) do if r.status==s then ok=true end end; if not ok then return false end; local p=cjson.decode(ARGV[2]); if p.events then local seen={}; local events=r.events or {}; for _,e in ipairs(events) do seen[e.eventId]=true end; for _,e in ipairs(p.events) do if not seen[e.eventId] then table.insert(events,e); seen[e.eventId]=true end end; r.events=events; p.events=nil end; for k,v in pairs(p) do r[k]=v end; local out=cjson.encode(r); redis.call('SET',KEYS[1],out,'PX',86400000); return out`,
    });
    registered.add(redis);
  }
  const prefix = "eevee:platform:state:";
  return {
    claim: async (key, ttl) =>
      (await redis.runCommand(RESERVE, [prefix + key, "1", ttl])) === "OK",
    create: async (key, value) =>
      (await redis.runCommand(RESERVE, [
        prefix + key,
        JSON.stringify(value),
        86400000,
      ])) === "OK",
    get: async (key) => {
      const value = await redis.get(prefix + key);
      return value ? JSON.parse(value) : null;
    },
    transition: async (key, allowed, patch) => {
      const result = await redis.runCommand(TRANSITION, [
        prefix + key,
        JSON.stringify(allowed),
        JSON.stringify(patch),
      ]);
      return result ? (JSON.parse(String(result)) as ExecutionRecord) : null;
    },
  };
}
