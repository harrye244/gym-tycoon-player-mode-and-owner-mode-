import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { jwtVerify } from "npm:jose@5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Firebase-Token",
};

const COOLDOWN_MS = 5 * 60 * 60 * 1000;
const FIREBASE_PROJECT_ID = "gym-game-18053";

let cachedKeys: Record<string, string> | null = null;
let keysFetchedAt = 0;

async function getFirebasePublicKeys(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedKeys && now - keysFetchedAt < 3600000) return cachedKeys;
  const res = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  if (!res.ok) throw new Error("Failed to fetch Firebase public keys");
  cachedKeys = await res.json();
  keysFetchedAt = now;
  return cachedKeys!;
}

async function verifyFirebaseToken(token: string): Promise<{ uid: string } | null> {
  try {
    const [headerB64] = token.split(".");
    const header = JSON.parse(atob(headerB64));
    const kid = header.kid;
    if (!kid) return null;

    const keys = await getFirebasePublicKeys();
    const pem = keys[kid];
    if (!pem) return null;

    const key = await crypto.subtle.importKey(
      "spki",
      pemToDer(pem),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );

    const { payload } = await jwtVerify(token, key, {
      algorithms: ["RS256"],
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });

    if (!payload.sub) return null;
    return { uid: payload.sub as string };
  } catch {
    return null;
  }
}

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN.*?-----/g, "")
    .replace(/-----END.*?-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const firebaseToken = req.headers.get("X-Firebase-Token");
    if (!firebaseToken) {
      return new Response(JSON.stringify({ error: "Missing X-Firebase-Token header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userInfo = await verifyFirebaseToken(firebaseToken);
    if (!userInfo) {
      return new Response(JSON.stringify({ error: "Invalid Firebase token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userInfo.uid;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    if (req.method === "GET") {
      const url = new URL(req.url);
      const mode = url.searchParams.get("mode") || "owner";
      const potionId = url.searchParams.get("potion_id");

      let query = supabase
        .from("potion_cooldowns")
        .select("potion_id, used_at, cooldown_ms, mode")
        .eq("user_id", userId);

      if (potionId) {
        query = query.eq("potion_id", potionId);
      }
      if (mode) {
        query = query.eq("mode", mode);
      }

      const { data, error } = await query;
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const now = Date.now();
      const cooldowns = (data || []).map((row: { potion_id: string; used_at: string; cooldown_ms: number; mode: string }) => {
        const usedAt = new Date(row.used_at).getTime();
        const remaining = Math.max(0, row.cooldown_ms - (now - usedAt));
        return {
          potion_id: row.potion_id,
          mode: row.mode,
          used_at: row.used_at,
          remaining_ms: remaining,
          on_cooldown: remaining > 0,
        };
      });

      return new Response(JSON.stringify({ cooldowns }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (req.method === "POST") {
      const body = await req.json();
      const { potion_id, mode, cooldown_ms } = body;

      if (!potion_id || !mode) {
        return new Response(JSON.stringify({ error: "Missing potion_id or mode" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const effectiveCooldown = cooldown_ms || COOLDOWN_MS;

      const { data: existing, error: fetchError } = await supabase
        .from("potion_cooldowns")
        .select("used_at, cooldown_ms")
        .eq("user_id", userId)
        .eq("potion_id", potion_id)
        .eq("mode", mode)
        .maybeSingle();

      if (fetchError) {
        return new Response(JSON.stringify({ error: fetchError.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (existing) {
        const usedAt = new Date(existing.used_at).getTime();
        const remaining = existing.cooldown_ms - (Date.now() - usedAt);
        if (remaining > 0) {
          return new Response(JSON.stringify({
            error: "Potion is on cooldown",
            remaining_ms: remaining,
            on_cooldown: true,
          }), {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { error: updateError } = await supabase
          .from("potion_cooldowns")
          .update({ used_at: new Date().toISOString(), cooldown_ms: effectiveCooldown })
          .eq("user_id", userId)
          .eq("potion_id", potion_id)
          .eq("mode", mode);

        if (updateError) {
          return new Response(JSON.stringify({ error: updateError.message }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } else {
        const { error: insertError } = await supabase
          .from("potion_cooldowns")
          .insert({
            user_id: userId,
            potion_id,
            mode,
            used_at: new Date().toISOString(),
            cooldown_ms: effectiveCooldown,
          });

        if (insertError) {
          return new Response(JSON.stringify({ error: insertError.message }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      return new Response(JSON.stringify({
        success: true,
        potion_id,
        mode,
        cooldown_ms: effectiveCooldown,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
