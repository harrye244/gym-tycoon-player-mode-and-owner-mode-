const startingState = {
  day: 1,
  cash: 700,
  members: 12,
  reputation: 24,
  price: 35,
  lastIncome: 0,
  recoveryCooldown: 0,
  gems: 0,
  playedSeconds: 0,
  lastDailyGemDate: "",
  claimedRepGemMilestones: [],
  ownedGyms: [],
  customerRequests: {
    active: null,
    nextOfferDay: 2
  },
  social: {
    feed: [],
    nextPostId: 1,
    lastSeenPostId: 0,
    uiView: "feed",
    lastTickDay: 1,
    owner: { followers: 0, claimedMilestones: [], lastInfluencerDay: -999, lastViralDay: -999, lastPostDay: -999, postsThisDay: 0, lastDayDelta: 0 },
    player: { followers: 0, claimedMilestones: [], lastWorkout: null, lastDayDelta: 0 }
  },
  gameMode: "owner",
  gymName: "Iron District",
  player: {
    name: "Rookie Lifter",
    muscle: 5,
    fitness: 5,
    energy: 100,
    level: 1,
    xp: 0,
    cash: 120,
    activeMachine: null,
    activeBuffs: [],
    dietMode: "maintain",
    calories: 2000,
    maxCalories: 3000,
    weight: 150,
    bodyFat: 20,
    appearance: {
      skin: "#c68642",
      hair: "#2a2018",
      hairStyle: "short",
      shirt: "#ef5d38",
      pants: "#252b2e",
      shoes: "#1a1d1f"
    },
    bodyStats: {
      chest: 2,
      back: 2,
      legs: 2,
      arms: 2,
      cardio: 2
    },
    machineWeights: {},
    personalRecords: {}
  },
};

const state = {
  ...startingState,
  rebirths: 0,
  user: null,
  tutorialComplete: false,
  ownerActiveBuffs: [],
  potionCooldowns: {},
  ownerPotionCooldowns: {},
  currentFloor: 1,
  playerCurrentFloor: 1,
  log: ["You opened Iron District with cheap mirrors, old plates, and a very brave dream."]
};

/** Owner Mode: which floor shows this upgrade (1 = starter deck, 2–6 = expansion). */
const OWNER_MAX_FLOOR = 6;

function getRoomFloor(upgrade) {
  if (!upgrade.minRebirth) return 1;
  if (upgrade.minRebirth <= 3) return 2;
  if (upgrade.minRebirth <= 6) return 3;
  if (upgrade.minRebirth <= 9) return 4;
  if (upgrade.minRebirth <= 14) return 5;
  return 6;
}

function rebirthRequirementLabel(item) {
  if (!item.minRebirth) return "";
  return `Requires Rebirth ${item.minRebirth}+`;
}

/** Player Mode: max floor index for gym navigation (1 = starter deck). */
const PLAYER_MAX_FLOOR = 8;

function getMachineFloor(machine) {
  if (!machine.minLevel) return 1;
  if (machine.minLevel <= 10) return 2;
  if (machine.minLevel <= 22) return 3;
  if (machine.minLevel <= 40) return 4;
  if (machine.minLevel <= 62) return 5;
  if (machine.minLevel <= 88) return 6;
  if (machine.minLevel <= 110) return 7;
  return 8;
}

function playerLevelRequirementLabel(machine) {
  if (!machine.minLevel) return "";
  return `Requires Level ${machine.minLevel}+`;
}

function switchFloor(floor) {
  state.currentFloor = floor;
  saveGame();
  render();
}

function switchPlayerFloor(floor) {
  if (state.player.activeMachine) {
    dismountPlayer("floor switch");
  }
  state.playerCurrentFloor = floor;
  saveGame();
  render();
}

function updateFloorButtons() {
  const floorControls = document.getElementById("floorControls");
  if (!floorControls) return;
  
  floorControls.querySelectorAll(".floor-button").forEach((button) => {
    const floor = parseInt(button.dataset.floor);
    button.classList.toggle("active", floor === state.currentFloor);
  });
}

function updatePlayerFloorButtons() {
  const floorControls = document.getElementById("playerFloorControls");
  if (!floorControls) return;
  
  floorControls.querySelectorAll(".floor-button").forEach((button) => {
    const floor = parseInt(button.dataset.floor);
    button.classList.toggle("active", floor === state.playerCurrentFloor);
  });
}

// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyDjOtiMKwMnD2ova_Q5wRjPfq6jHbnEBjc",
  authDomain: "gym-game-18053.firebaseapp.com",
  projectId: "gym-game-18053",
  storageBucket: "gym-game-18053.firebasestorage.app",
  messagingSenderId: "389959172916",
  appId: "1:389959172916:web:e1b71b48fa43a59ddedb61",
  measurementId: "G-CFD9GE868D"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const SUPABASE_URL = "https://gqybeogdeeojbvlneumi.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxeWJlb2dkZWVvamJ2bG5ldW1pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkzMTEzODksImV4cCI6MjA5NDg4NzM4OX0.LpVQ8y9GdftnOKdOPtAZHDUhIaChoX_NdbmdvMJAVLU";

let _supabaseBackoffUntil = 0;
const SUPABASE_BACKOFF_MS = 30000;

function _supabaseIsBlocked() {
  return Date.now() < _supabaseBackoffUntil;
}

function _supabaseBlockRequests() {
  _supabaseBackoffUntil = Date.now() + SUPABASE_BACKOFF_MS;
}

async function getSupabaseAuthHeaders() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    return {
      "Authorization": `Bearer ${token}`,
      "apikey": SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    };
  } catch (e) {
    console.warn("[PotionCooldown] Failed to get auth token:", e);
    return null;
  }
}

async function serverRecordPotionUse(potionId, mode, cooldownMs) {
  if (!SUPABASE_URL || !auth.currentUser || _supabaseIsBlocked()) return;
  try {
    const headers = await getSupabaseAuthHeaders();
    if (!headers) return;
    const res = await fetch(`${SUPABASE_URL}/functions/v1/potion-cooldown`, {
      method: "POST",
      headers,
      body: JSON.stringify({ potion_id: potionId, mode, cooldown_ms: cooldownMs }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) _supabaseBlockRequests();
    }
  } catch (_) {
    _supabaseBlockRequests();
  }
}

async function serverCheckPotionCooldowns(mode) {
  if (!SUPABASE_URL || !auth.currentUser || _supabaseIsBlocked()) return {};
  try {
    const headers = await getSupabaseAuthHeaders();
    if (!headers) return {};
    const res = await fetch(`${SUPABASE_URL}/functions/v1/potion-cooldown?mode=${mode}`, {
      method: "GET",
      headers,
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) _supabaseBlockRequests();
      return {};
    }
    const data = await res.json();
    const map = {};
    for (const c of data.cooldowns || []) {
      if (c.on_cooldown) {
        map[c.potion_id] = { usedAt: new Date(c.used_at).getTime(), remainingMs: c.remaining_ms };
      }
    }
    return map;
  } catch (_) {
    _supabaseBlockRequests();
    return {};
  }
}

let _syncInProgress = false;

async function syncServerCooldowns() {
  if (!SUPABASE_URL || !auth.currentUser || _supabaseIsBlocked() || _syncInProgress) return;
  _syncInProgress = true;
  try {
    const [ownerCooldowns, playerCooldowns] = await Promise.all([
      serverCheckPotionCooldowns("owner"),
      serverCheckPotionCooldowns("player"),
    ]);
    for (const [potionId, info] of Object.entries(ownerCooldowns)) {
      if (info.remainingMs > 0) {
        const localLastUsed = state.ownerPotionCooldowns[potionId] || 0;
        if (info.usedAt > localLastUsed) {
          state.ownerPotionCooldowns[potionId] = info.usedAt;
        }
      }
    }
    for (const [potionId, info] of Object.entries(playerCooldowns)) {
      if (info.remainingMs > 0) {
        const localLastUsed = state.potionCooldowns[potionId] || 0;
        if (info.usedAt > localLastUsed) {
          state.potionCooldowns[potionId] = info.usedAt;
        }
      }
    }
  } catch (_) {
    _supabaseBlockRequests();
  } finally {
    _syncInProgress = false;
  }
}

const RIVAL_DEFAULTS = [
  { name: "Flex Factory", reputation: 34, members: 15, growth: 3, socialFollowers: 820 },
  { name: "Peak House", reputation: 48, members: 22, growth: 2, socialFollowers: 1550 },
  { name: "Metro Muscle", reputation: 62, members: 31, growth: 2, socialFollowers: 2600 },
  { name: "Gold Bar Fitness", reputation: 78, members: 44, growth: 1, socialFollowers: 4200 }
];

const rivals = RIVAL_DEFAULTS.map(r => ({ ...r }));

const upgrades = [
  {
    id: "cardio",
    name: "Cardio Row",
    icon: "RUN",
    description: "Treadmills and bikes bring steady beginner traffic.",
    baseCost: 190,
    income: 42,
    rep: 3,
    x: 6,
    y: 10,
    w: 28,
    h: 26,
    level: 0
  },
  {
    id: "weights",
    name: "Free Weights",
    icon: "KG",
    description: "Benches, racks, and plates make the gym feel serious.",
    baseCost: 280,
    income: 64,
    rep: 5,
    x: 38,
    y: 10,
    w: 28,
    h: 31,
    level: 0
  },
  {
    id: "studio",
    name: "Class Studio",
    icon: "HIIT",
    description: "Group classes create big reputation jumps.",
    baseCost: 620,
    income: 78,
    rep: 8,
    x: 69,
    y: 10,
    w: 24,
    h: 31,
    level: 0
  },
  {
    id: "locker",
    name: "Locker Rooms",
    icon: "SPA",
    description: "Cleaner changing rooms keep premium members happy.",
    baseCost: 390,
    income: 34,
    rep: 7,
    x: 6,
    y: 45,
    w: 25,
    h: 24,
    level: 0
  },
  {
    id: "juice",
    name: "Juice Bar",
    icon: "BAR",
    description: "Smoothies add a second stream of cash.",
    baseCost: 780,
    income: 108,
    rep: 4,
    x: 38,
    y: 45,
    w: 24,
    h: 21,
    level: 0
  },
  {
    id: "recovery",
    name: "Recovery Lounge",
    icon: "REC",
    description: "Massage chairs and stretching space attract loyal regulars.",
    baseCost: 1100,
    income: 135,
    rep: 10,
    x: 67,
    y: 45,
    w: 26,
    h: 25,
    level: 0
  },
  {
    id: "boxing",
    name: "Boxing Room",
    icon: "BOX",
    description: "Heavy bags and coaching pads attract serious competitors.",
    baseCost: 1450,
    income: 185,
    rep: 13,
    minRebirth: 1,
    x: 6,
    y: 10,
    w: 27,
    h: 16,
    level: 0
  },
  {
    id: "sauna",
    name: "Sauna Suite",
    icon: "HOT",
    description: "Premium recovery space raises reputation and membership value.",
    baseCost: 2200,
    income: 245,
    rep: 17,
    minRebirth: 2,
    x: 37,
    y: 10,
    w: 25,
    h: 16,
    level: 0
  },
  {
    id: "pool",
    name: "Swim Zone",
    icon: "POOL",
    description: "A full aquatic room turns the gym into a local destination.",
    baseCost: 3400,
    income: 360,
    rep: 24,
    minRebirth: 3,
    x: 67,
    y: 10,
    w: 26,
    h: 16,
    level: 0
  },
  {
    id: "yoga",
    name: "Yoga Studio",
    icon: "OM",
    description: "Peaceful classes attract wellness-focused members with high retention.",
    baseCost: 4800,
    income: 490,
    rep: 32,
    minRebirth: 4,
    x: 6,
    y: 10,
    w: 27,
    h: 16,
    level: 0
  },
  {
    id: "crossfit",
    name: "CrossFit Zone",
    icon: "XFT",
    description: "High-intensity functional training brings dedicated athletes.",
    baseCost: 6500,
    income: 640,
    rep: 41,
    minRebirth: 5,
    x: 37,
    y: 10,
    w: 25,
    h: 16,
    level: 0
  },
  {
    id: "climbing",
    name: "Climbing Wall",
    icon: "CLB",
    description: "Bouldering and rope climbing attract adventure seekers.",
    baseCost: 8800,
    income: 820,
    rep: 52,
    minRebirth: 6,
    x: 67,
    y: 10,
    w: 26,
    h: 16,
    level: 0
  },
  {
    id: "spin",
    name: "Spin Studio",
    icon: "SPN",
    description: "High-energy cycling classes pack the house during peak hours.",
    baseCost: 11500,
    income: 1020,
    rep: 65,
    minRebirth: 7,
    x: 6,
    y: 10,
    w: 27,
    h: 16,
    level: 0
  },
  {
    id: "pilates",
    name: "Pilates Room",
    icon: "PLT",
    description: "Core-focused classes attract premium members seeking long-term results.",
    baseCost: 15000,
    income: 1280,
    rep: 80,
    minRebirth: 8,
    x: 37,
    y: 10,
    w: 25,
    h: 16,
    level: 0
  },
  {
    id: "basketball",
    name: "Basketball Court",
    icon: "BBL",
    description: "Full court attracts teams and creates a community hub.",
    baseCost: 19500,
    income: 1600,
    rep: 98,
    minRebirth: 9,
    x: 67,
    y: 10,
    w: 26,
    h: 16,
    level: 0
  },
  {
    id: "olympic-deck",
    name: "Olympic Lifting Deck",
    icon: "OLY",
    description: "Competition platforms and calibrated plates for serious strength athletes.",
    baseCost: 26500,
    income: 2080,
    rep: 118,
    minRebirth: 10,
    x: 6,
    y: 10,
    w: 27,
    h: 16,
    level: 0
  },
  {
    id: "sports-lab",
    name: "Sports Science Lab",
    icon: "LAB",
    description: "VO2 testing and movement screens help members train smarter and stay longer.",
    baseCost: 31800,
    income: 2480,
    rep: 138,
    minRebirth: 11,
    x: 37,
    y: 10,
    w: 25,
    h: 16,
    level: 0
  },
  {
    id: "hydro-circuit",
    name: "Hydrotherapy Circuit",
    icon: "H2O",
    description: "Contrast pools and jets speed recovery and justify premium memberships.",
    baseCost: 38200,
    income: 2940,
    rep: 160,
    minRebirth: 12,
    x: 67,
    y: 10,
    w: 26,
    h: 16,
    level: 0
  },
  {
    id: "athletic-medicine",
    name: "Athletic Medicine Bay",
    icon: "MED",
    description: "On-site physio and taping stations keep competitors training year-round.",
    baseCost: 45800,
    income: 3480,
    rep: 185,
    minRebirth: 13,
    x: 6,
    y: 32,
    w: 42,
    h: 18,
    level: 0
  },
  {
    id: "strongman-yard",
    name: "Strongman Yard",
    icon: "YRD",
    description: "Yoke walks, stones, and sleds draw crowds and viral gym content.",
    baseCost: 54800,
    income: 4100,
    rep: 212,
    minRebirth: 14,
    x: 52,
    y: 32,
    w: 41,
    h: 18,
    level: 0
  },
  {
    id: "speed-turf",
    name: "Speed & Agility Turf",
    icon: "SPD",
    description: "Sprint lanes and agility ladders for athletes chasing explosive power.",
    baseCost: 65800,
    income: 4820,
    rep: 242,
    minRebirth: 15,
    x: 6,
    y: 6,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "cryo-suite",
    name: "Cryotherapy Suite",
    icon: "CRY",
    description: "Sub-zero recovery pods that scream elite training facility.",
    baseCost: 78800,
    income: 5660,
    rep: 275,
    minRebirth: 16,
    x: 37,
    y: 6,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "metabolic-lab",
    name: "Metabolic Testing Lab",
    icon: "MET",
    description: "Resting metabolic rate and lactate testing for data-driven programming.",
    baseCost: 94200,
    income: 6620,
    rep: 312,
    minRebirth: 17,
    x: 67,
    y: 6,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "celebrity-lounge",
    name: "Celebrity Members Lounge",
    icon: "VIP",
    description: "Private lounge, cold brew on tap, and velvet rope energy.",
    baseCost: 112500,
    income: 7720,
    rep: 352,
    minRebirth: 18,
    x: 6,
    y: 18,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "pro-conditioning",
    name: "Pro Conditioning Wing",
    icon: "PRO",
    description: "NFL-style prowlers and resisted sprints for next-level conditioning.",
    baseCost: 134000,
    income: 8980,
    rep: 396,
    minRebirth: 19,
    x: 37,
    y: 18,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "arena-rig",
    name: "Arena Rig System",
    icon: "RIG",
    description: "Modular rigging for team workouts and sponsored competitions.",
    baseCost: 159500,
    income: 10420,
    rep: 444,
    minRebirth: 20,
    x: 67,
    y: 18,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "cryo-pods",
    name: "Recovery Cryo Pods",
    icon: "POD",
    description: "Stacked cryo pods turn recovery into a premium throughput business.",
    baseCost: 189000,
    income: 12080,
    rep: 496,
    minRebirth: 21,
    x: 6,
    y: 30,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "biomech-bay",
    name: "Biomechanics Bay",
    icon: "BIO",
    description: "3D motion capture fine-tunes lifts and reduces injury risk.",
    baseCost: 223500,
    income: 13920,
    rep: 552,
    minRebirth: 22,
    x: 37,
    y: 30,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "power-cave",
    name: "Underground Power Cave",
    icon: "CAV",
    description: "Low ceilings, chalk clouds, and calibrated monolifts for max attempts.",
    baseCost: 263500,
    income: 15980,
    rep: 612,
    minRebirth: 23,
    x: 67,
    y: 30,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "sky-cardio",
    name: "Sky Deck Cardio Ring",
    icon: "SKY",
    description: "Glass-walled cardio with skyline views — members pay for the vibe.",
    baseCost: 309000,
    income: 18240,
    rep: 678,
    minRebirth: 24,
    x: 6,
    y: 42,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "posing-studio",
    name: "Championship Posing Studio",
    icon: "POS",
    description: "Stage lights and mirrors for physique athletes chasing the spotlight.",
    baseCost: 361000,
    income: 20780,
    rep: 748,
    minRebirth: 25,
    x: 37,
    y: 42,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "altitude-chamber",
    name: "VIP Altitude Chamber",
    icon: "ALT",
    description: "Simulated altitude training for endurance athletes and executives alike.",
    baseCost: 420000,
    income: 23580,
    rep: 824,
    minRebirth: 26,
    x: 67,
    y: 42,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "esports-recovery",
    name: "Esports Recovery Hybrid",
    icon: "ESR",
    description: "Gaming lounges meet recovery tech — a new revenue stream after hours.",
    baseCost: 487000,
    income: 26640,
    rep: 906,
    minRebirth: 27,
    x: 6,
    y: 54,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "championship-hall",
    name: "City Championship Hall",
    icon: "HOF",
    description: "Trophy cases and event seating host qualifiers and packed weekends.",
    baseCost: 563000,
    income: 30020,
    rep: 994,
    minRebirth: 28,
    x: 37,
    y: 54,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "invite-dojo",
    name: "National Invite Dojo",
    icon: "DOJ",
    description: "Invite-only martial arts floor with legendary guest coaches.",
    baseCost: 648000,
    income: 33720,
    rep: 1090,
    minRebirth: 29,
    x: 67,
    y: 54,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "legends-hall",
    name: "Hall of Legends Gallery",
    icon: "LEG",
    description: "Immersive exhibits celebrating members' PRs — motivation that prints money.",
    baseCost: 743000,
    income: 37780,
    rep: 1194,
    minRebirth: 30,
    x: 6,
    y: 66,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "hyperbaric-stack",
    name: "Hyperbaric Recovery Stack",
    icon: "HBX",
    description: "Stacked chambers for oxygen therapy — the ultimate premium upsell.",
    baseCost: 849000,
    income: 42240,
    rep: 1306,
    minRebirth: 31,
    x: 37,
    y: 66,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "contrast-ring",
    name: "Nano-Ice Contrast Ring",
    icon: "ICE",
    description: "Rapid contrast therapy ring keeps lines moving and recovery addictive.",
    baseCost: 968000,
    income: 47120,
    rep: 1428,
    minRebirth: 32,
    x: 67,
    y: 66,
    w: 26,
    h: 10,
    level: 0
  },
  {
    id: "strength-core",
    name: "Quantum Strength Core",
    icon: "QTM",
    description: "AI-guided load recommendations push every rep toward new PRs.",
    baseCost: 1102000,
    income: 52480,
    rep: 1560,
    minRebirth: 33,
    x: 6,
    y: 78,
    w: 27,
    h: 10,
    level: 0
  },
  {
    id: "skybridge-atrium",
    name: "Sponsor Skybridge Atrium",
    icon: "SKB",
    description: "Glass skybridge lined with sponsor activations and pop-up retail.",
    baseCost: 1254000,
    income: 58320,
    rep: 1702,
    minRebirth: 34,
    x: 37,
    y: 78,
    w: 25,
    h: 10,
    level: 0
  },
  {
    id: "apex-spire",
    name: "Apex Wellness Spire",
    icon: "APX",
    description: "The crown jewel — spa, strength, recovery, and skyline dining in one tower.",
    baseCost: 1425000,
    income: 64800,
    rep: 1860,
    minRebirth: 35,
    x: 67,
    y: 78,
    w: 26,
    h: 10,
    level: 0
  }
];

const foodItems = [
  {
    id: "apple",
    name: "Apple",
    description: "A healthy snack.",
    cashCost: 2,
    calories: 95,
    muscle: 0,
    fitness: 0
  },
  {
    id: "banana",
    name: "Banana",
    description: "Quick energy boost.",
    cashCost: 1,
    calories: 105,
    muscle: 0,
    fitness: 0
  },
  {
    id: "protein-bar",
    name: "Protein Bar",
    description: "High protein snack.",
    cashCost: 4,
    calories: 200,
    muscle: 1,
    fitness: 0
  },
  {
    id: "chicken-sandwich",
    name: "Chicken Sandwich",
    description: "Lean protein meal.",
    cashCost: 8,
    calories: 350,
    muscle: 2,
    fitness: 0
  },
  {
    id: "pasta",
    name: "Pasta Bowl",
    description: "Carb-heavy meal.",
    cashCost: 6,
    calories: 400,
    muscle: 0,
    fitness: 1
  },
  {
    id: "steak",
    name: "Steak",
    description: "Premium protein.",
    cashCost: 14,
    calories: 450,
    muscle: 3,
    fitness: 0
  },
  {
    id: "salad",
    name: "Garden Salad",
    description: "Low calorie option.",
    cashCost: 5,
    calories: 150,
    muscle: 0,
    fitness: 1
  },
  {
    id: "smoothie",
    name: "Fruit Smoothie",
    description: "Refreshing drink.",
    cashCost: 7,
    calories: 250,
    muscle: 0,
    fitness: 1
  }
];

const staff = [
  {
    id: "cleaner",
    name: "Cleaner",
    icon: "CLN",
    description: "Keeps the gym clean and protects reputation.",
    baseCost: 120,
    income: 0,
    rep: 2,
    level: 0
  },
  {
    id: "trainer",
    name: "Personal Trainer",
    icon: "PT",
    description: "Helps members get better results and increases reputation.",
    baseCost: 250,
    income: 15,
    rep: 3,
    level: 0
  },
  {
    id: "receptionist",
    name: "Receptionist",
    icon: "REC",
    description: "Handles member check-ins and improves member growth.",
    baseCost: 180,
    income: 10,
    rep: 1,
    level: 0
  },
  {
    id: "marketing-coordinator",
    name: "Marketing Coordinator",
    icon: "MKT",
    description: "Runs local promos and social posts to quietly grow walk-ins and word of mouth.",
    baseCost: 380,
    income: 8,
    rep: 4,
    minRebirth: 2,
    level: 0
  },
  {
    id: "membership-advisor",
    name: "Membership Advisor",
    icon: "ADV",
    description: "Closes trials and upsells annual plans — strong for member count, lighter on prestige.",
    baseCost: 720,
    income: 24,
    rep: 3,
    minRebirth: 5,
    level: 0
  },
  {
    id: "head-coach",
    name: "Head Coach",
    icon: "HDC",
    description: "Programs team training blocks and standards so results look elite on the floor.",
    baseCost: 1180,
    income: 16,
    rep: 6,
    minRebirth: 9,
    level: 0
  },
  {
    id: "wellness-director",
    name: "Wellness Director",
    icon: "WLN",
    description: "Recovery lounge, nutrition talks, and member check-ins that polish your reputation.",
    baseCost: 1520,
    income: 12,
    rep: 7,
    minRebirth: 12,
    level: 0
  },
  {
    id: "operations-director",
    name: "Operations Director",
    icon: "OPS",
    description: "Streamlines staffing and peak-hour flow — pricey, but lifts revenue and member experience.",
    baseCost: 2350,
    income: 30,
    rep: 5,
    minRebirth: 17,
    level: 0
  }
];

const chainGyms = [
  {
    id: "express",
    name: "Express Gym",
    icon: "2X",
    description: "A compact second location with basic weights and cardio.",
    tagline: "Fast membership velocity near commuter rail.",
    neighborhood: "Airport logistics corridor",
    footprint: "6,200 sq ft",
    memberMix: "Shift workers, airport crew, high trial traffic",
    highlights: [
      "Low build-out cost per member slot",
      "New Year promos spike sign-ups",
      "Parking is tight — churn spikes if crowding ignored"
    ],
    cashCost: 18000,
    gemCost: 8,
    income: 950,
    members: 18,
    rep: 2
  },
  {
    id: "suburban",
    name: "Suburban Fitness",
    icon: "3X",
    description: "A busy neighborhood gym with strong recurring memberships.",
    tagline: "Family memberships and school-season rhythm.",
    neighborhood: "Ring suburb / good school district",
    footprint: "11,400 sq ft",
    memberMix: "Families, weekend warriors, youth sports parents",
    highlights: [
      "Strong recurring EFT drafts",
      "Kids' zone drives parent retention",
      "Summer slowdown unless camps are marketed"
    ],
    cashCost: 42000,
    gemCost: 15,
    income: 2100,
    members: 42,
    rep: 4
  },
  {
    id: "downtown",
    name: "Downtown Club",
    icon: "4X",
    description: "Premium city floor space with high-value members.",
    tagline: "Lunch-hour executives and boutique class demand.",
    neighborhood: "CBD / financial district",
    footprint: "14,800 sq ft",
    memberMix: "Corporate wellness stipends, boutique class buyers",
    highlights: [
      "High ARPU on small group training",
      "Lease escalators written into the contract",
      "Competition from luxury hotel gyms next door"
    ],
    cashCost: 95000,
    gemCost: 26,
    income: 5200,
    members: 88,
    rep: 7
  },
  {
    id: "elite",
    name: "Elite Training Center",
    icon: "5X",
    description: "A flagship location for athletes, classes, and personal training.",
    tagline: "Performance floor, film room, and invite-only blocks.",
    neighborhood: "Sports district / arena adjacency",
    footprint: "22,000 sq ft",
    memberMix: "Semi-pro athletes, prep programs, high-ticket PT",
    highlights: [
      "Premium PT and small-group blocks",
      "Equipment refresh budget is non-negotiable",
      "Reputation risk if coaching quality slips"
    ],
    cashCost: 185000,
    gemCost: 42,
    income: 11800,
    members: 150,
    rep: 11
  },
  {
    id: "campus-corner",
    name: "Campus Corner Gym",
    icon: "U",
    description: "High foot traffic near a major university.",
    tagline: "Semester waves, club sports tie-ins, late-night energy.",
    neighborhood: "University town main drag",
    footprint: "7,800 sq ft",
    memberMix: "Students, faculty, club athletes",
    highlights: [
      "Back-to-school and finals-week sign-up surges",
      "Budget-sensitive — price discipline matters",
      "Summer dip unless you run alumni summer passes"
    ],
    cashCost: 112000,
    gemCost: 19,
    income: 4600,
    members: 44,
    rep: 3
  },
  {
    id: "industrial-loft",
    name: "Industrial Loft Lifting",
    icon: "LOF",
    description: "Converted warehouse with open rig space and strong social buzz.",
    tagline: "Chalk-friendly culture and influencer-friendly aesthetics.",
    neighborhood: "Arts & warehouse district",
    footprint: "16,500 sq ft",
    memberMix: "Powerlifters, CrossFit-style crews, content creators",
    highlights: [
      "High social reach from member posts",
      "HVAC and noise complaints need proactive ops",
      "Peak congestion at 5–7pm requires floor pacing"
    ],
    cashCost: 168000,
    gemCost: 33,
    income: 8800,
    members: 72,
    rep: 6
  },
  {
    id: "harbor-rowing",
    name: "Harbor Row & Conditioning",
    icon: "ROW",
    description: "Waterfront cardio deck plus erg bays and cold plunge.",
    tagline: "Endurance crowd, corporate retreats, and scenic classes.",
    neighborhood: "Marina / waterfront promenade",
    footprint: "13,200 sq ft",
    memberMix: "Rowing clubs, triathletes, boutique endurance tourists",
    highlights: [
      "Outdoor deck commands premium class pricing",
      "Weather cancels need a backup studio plan",
      "Salt air increases maintenance on steel frames"
    ],
    cashCost: 218000,
    gemCost: 46,
    income: 13200,
    members: 118,
    rep: 9,
    minRebirth: 11
  },
  {
    id: "metro-aerie",
    name: "Metro Aerie Athletic",
    icon: "SKY",
    description: "High-rise club with skyline cardio and executive lockers.",
    tagline: "Concierge feel without a hotel brand attached.",
    neighborhood: "Midtown tower podium",
    footprint: "18,600 sq ft (split-level)",
    memberMix: "Executives, remote leads, premium wellness spenders",
    highlights: [
      "Skyline views support premium dues",
      "Elevator throughput caps peak class sizes",
      "Security and access control are ongoing costs"
    ],
    cashCost: 338000,
    gemCost: 60,
    income: 21200,
    members: 228,
    rep: 16,
    minRebirth: 15
  },
  {
    id: "desert-club",
    name: "Desert Ridge Performance Club",
    icon: "SUN",
    description: "Resort-adjacent club with outdoor sled hill and recovery spa.",
    tagline: "Snowbirds, golf academies, and dry-heat training tourism.",
    neighborhood: "Resort corridor / high-net-worth enclave",
    footprint: "28,500 sq ft + outdoor turf",
    memberMix: "Executives on extended stays, golf performance, spa cross-sell",
    highlights: [
      "Spa and recovery upsell lift blended margins",
      "Seasonal occupancy swings with tourism",
      "Water and cooling infrastructure is capital-heavy"
    ],
    cashCost: 468000,
    gemCost: 76,
    income: 28500,
    members: 268,
    rep: 21,
    minRebirth: 18
  }
];

const els = {
  app: document.querySelector(".app"),
  onboarding: document.querySelector("#onboardingOverlay"),
  signupStep: document.querySelector("#signupStep"),
  newTutorialOverlay: document.querySelector("#newTutorialOverlay"),
  newTutorialEyebrow: document.querySelector("#newTutorialEyebrow"),
  newTutorialTitle: document.querySelector("#newTutorialTitle"),
  newTutorialText: document.querySelector("#newTutorialText"),
  tutorialPromoCard: document.querySelector("#tutorialPromoCard"),
  tutorialPromoTitle: document.querySelector("#tutorialPromoTitle"),
  tutorialPromoBody: document.querySelector("#tutorialPromoBody"),
  newTutorialTryPlayer: document.querySelector("#newTutorialTryPlayer"),
  newTutorialHighlight: document.querySelector("#newTutorialHighlight"),
  newTutorialSteps: document.querySelector("#newTutorialSteps"),
  newTutorialClose: document.querySelector("#newTutorialClose"),
  newTutorialSkip: document.querySelector("#newTutorialSkip"),
  newTutorialBack: document.querySelector("#newTutorialBack"),
  newTutorialNext: document.querySelector("#newTutorialNext"),
  signupForm: document.querySelector("#signupForm"),
  nameInputLabel: document.querySelector("#nameInputLabel"),
  emailInput: document.querySelector("#emailInput"),
  passwordInput: document.querySelector("#passwordInput"),
  gymNameInput: document.querySelector("#gymNameInput"),
  gymName: document.querySelector("#gymName"),
  cashLabel: document.querySelector("#cashLabel"),
  membersLabel: document.querySelector("#membersLabel"),
  repLabel: document.querySelector("#repLabel"),
  dayLabel: document.querySelector("#dayLabel"),
  rebirthLabel: document.querySelector("#rebirthLabel"),
  cash: document.querySelector("#cashStat"),
  members: document.querySelector("#membersStat"),
  rep: document.querySelector("#repStat"),
  day: document.querySelector("#dayStat"),
  rebirths: document.querySelector("#rebirthStat"),
  gems: document.querySelector("#gemStat"),
  floor: document.querySelector("#floor"),
  upgrades: document.querySelector("#upgradesList"),
  requestNotification: document.querySelector("#requestNotification"),
  customerRequestPanel: document.querySelector("#customerRequestPanel"),
  customerRequestTimer: document.querySelector("#customerRequestTimer"),
  customerRequestText: document.querySelector("#customerRequestText"),
  customerRequestProgress: document.querySelector("#customerRequestProgress"),
  customerRequestReward: document.querySelector("#customerRequestReward"),
  socialNotification: document.querySelector("#socialNotification"),
  socialAccountName: document.querySelector("#socialAccountName"),
  socialAccountHint: document.querySelector("#socialAccountHint"),
  socialFollowerCount: document.querySelector("#socialFollowerCount"),
  socialFollowerTrend: document.querySelector("#socialFollowerTrend"),
  socialPostInput: document.querySelector("#socialPostInput"),
  socialPostButton: document.querySelector("#socialPostButton"),
  socialQuickPostButton: document.querySelector("#socialQuickPostButton"),
  socialSubtabs: document.querySelectorAll(".social-subtab"),
  socialUnreadBadge: document.querySelector("#socialUnreadBadge"),
  socialFeedView: document.querySelector("#socialFeedView"),
  socialNotificationsView: document.querySelector("#socialNotificationsView"),
  socialFeed: document.querySelector("#socialFeed"),
  socialNotifications: document.querySelector("#socialNotifications"),
  socialClearNotifications: document.querySelector("#socialClearNotifications"),
  staff: document.querySelector("#staffList"),
  playerActions: document.querySelector("#playerActions"),
  playerPotionList: document.querySelector("#playerPotionList"),
  playerBuffList: document.querySelector("#playerBuffList"),
  ownerBuffList: document.querySelector("#ownerBuffList"),
  ownerPotionList: document.querySelector("#ownerPotionList"),
  playerXpBar: document.querySelector("#playerXpBar"),
  playerXpText: document.querySelector("#playerXpText"),
  leaderboard: document.querySelector("#leaderboardList"),
  chainList: document.querySelector("#chainList"),
  chainSummary: document.querySelector("#chainSummary"),
  chainPanelText: document.querySelector("#chainPanelText"),
  chainGymModal: document.querySelector("#chainGymModal"),
  chainGymModalClose: document.querySelector("#chainGymModalClose"),
  chainGymModalContent: document.querySelector("#chainGymModalContent"),
  log: document.querySelector("#log"),
  newDay: document.querySelector("#newDayButton"),
  modeSwitch: document.querySelector("#modeSwitchButton"),
  price: document.querySelector("#priceSlider"),
  priceValue: document.querySelector("#priceValue"),
  recoveryButton: document.querySelector("#recoveryButton"),
  recoveryText: document.querySelector("#recoveryText"),
  gemPanelTotal: document.querySelector("#gemPanelTotal"),
  replayTutorialButton: document.querySelector("#replayTutorialButton"),
  logoutButton: document.querySelector("#logoutButton"),
  resetGameButton: document.querySelector("#resetGameButton"),
  dailyGemText: document.querySelector("#dailyGemText"),
  dailyGemButton: document.querySelector("#dailyGemButton"),
  repGemText: document.querySelector("#repGemText"),
  repGemNext: document.querySelector("#repGemNext"),
  mood: document.querySelector("#moodLine"),
  stars: document.querySelector("#ratingStars"),
  rebirthButton: document.querySelector("#rebirthButton"),
  rebirthRequirement: document.querySelector("#rebirthRequirement"),
  rebirthBoost: document.querySelector("#rebirthBoost"),
  characterBtn: document.querySelector("#characterBtn"),
  characterModal: document.querySelector("#characterModal"),
  characterModalClose: document.querySelector("#characterModalClose"),
  characterPreview: document.querySelector("#characterPreview"),
  characterStats: document.querySelector("#characterStats"),
  characterCustomize: document.querySelector("#characterCustomize"),
  settingsButton: document.querySelector("#settingsButton"),
  settingsModal: document.querySelector("#settingsModal"),
  settingsModalClose: document.querySelector("#settingsModalClose"),
  settingsEmail: document.querySelector("#settingsEmail"),
  logoutButton: document.querySelector("#logoutButton"),
  resetGameButton: document.querySelector("#resetGameButton"),
  accountBadge: document.querySelector("#accountBadge"),
  authTabs: document.querySelectorAll(".auth-tab"),
  authEyebrow: document.querySelector("#authEyebrow"),
  authTitle: document.querySelector("#authTitle"),
  authSubmit: document.querySelector("#authSubmit"),
  authNote: document.querySelector("#authNote"),
  nameLabel: document.querySelector("#nameLabel")
};

const workoutMachines = [
  {
    id: "bench",
    name: "Bench Press",
    icon: "BP",
    type: "bench",
    area: "Free Weights",
    muscleGroup: "chest",
    weightable: true,
    defaultWeight: 45,
    weightStep: 5,
    baseMaxLift: 45,
    x: 3,
    y: 11,
    w: 30,
    h: 34,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 9,
    muscle: 3,
    fitness: 0,
    xp: 12
  },
  {
    id: "treadmill",
    name: "Treadmill",
    icon: "TM",
    type: "treadmill",
    area: "Cardio",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 3,
    weightStep: 1,
    maxIntensity: 10,
    x: 35,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 7,
    muscle: 0,
    fitness: 3,
    xp: 11
  },
  {
    id: "deadlift",
    name: "Deadlift",
    icon: "DL",
    type: "deadlift",
    area: "Power Platform",
    muscleGroup: "back",
    weightable: true,
    defaultWeight: 95,
    weightStep: 10,
    baseMaxLift: 95,
    x: 67,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 78,
    avatarTop: 40,
    energy: 11,
    muscle: 4,
    fitness: 1,
    xp: 14
  },
  {
    id: "squat",
    name: "Squat Rack",
    icon: "SQ",
    type: "squat",
    area: "Squat Zone",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 65,
    weightStep: 5,
    baseMaxLift: 65,
    x: 3,
    y: 52,
    w: 30,
    h: 34,
    avatarLeft: 14,
    avatarTop: 68,
    energy: 10,
    muscle: 3,
    fitness: 1,
    xp: 13
  },
  {
    id: "cable",
    name: "Cable Machine",
    icon: "CB",
    type: "cable",
    area: "Cable Station",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 30,
    weightStep: 5,
    baseMaxLift: 30,
    x: 35,
    y: 52,
    w: 28,
    h: 34,
    avatarLeft: 46,
    avatarTop: 70,
    energy: 8,
    muscle: 2,
    fitness: 2,
    xp: 12
  },
  {
    id: "rowing",
    name: "Rowing Machine",
    icon: "RW",
    type: "rowing",
    area: "Row Zone",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 3,
    weightStep: 1,
    maxIntensity: 10,
    x: 67,
    y: 52,
    w: 28,
    h: 34,
    avatarLeft: 78,
    avatarTop: 69,
    energy: 8,
    muscle: 1,
    fitness: 3,
    xp: 12
  },
  {
    id: "lat-pulldown",
    name: "Lat Pulldown",
    icon: "LP",
    type: "lat-pulldown",
    area: "Cable Station",
    muscleGroup: "back",
    weightable: true,
    defaultWeight: 40,
    weightStep: 5,
    baseMaxLift: 40,
    minLevel: 5,
    x: 3,
    y: 11,
    w: 30,
    h: 34,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 9,
    muscle: 3,
    fitness: 1,
    xp: 13
  },
  {
    id: "leg-press",
    name: "Leg Press",
    icon: "LP",
    type: "leg-press",
    area: "Squat Zone",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 180,
    weightStep: 20,
    baseMaxLift: 180,
    minLevel: 8,
    x: 35,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 10,
    muscle: 4,
    fitness: 1,
    xp: 14
  },
  {
    id: "elliptical",
    name: "Elliptical",
    icon: "EL",
    type: "elliptical",
    area: "Cardio",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 4,
    weightStep: 1,
    maxIntensity: 10,
    minLevel: 10,
    x: 67,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 78,
    avatarTop: 40,
    energy: 7,
    muscle: 1,
    fitness: 3,
    xp: 12
  },
  {
    id: "overhead-press",
    name: "Overhead Press",
    icon: "OP",
    type: "overhead-press",
    area: "Free Weights",
    muscleGroup: "shoulders",
    weightable: true,
    defaultWeight: 35,
    weightStep: 5,
    baseMaxLift: 35,
    minLevel: 15,
    x: 3,
    y: 52,
    w: 30,
    h: 34,
    avatarLeft: 14,
    avatarTop: 68,
    energy: 10,
    muscle: 3,
    fitness: 1,
    xp: 14
  },
  {
    id: "leg-curl",
    name: "Leg Curl",
    icon: "LC",
    type: "leg-curl",
    area: "Squat Zone",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 50,
    weightStep: 5,
    baseMaxLift: 50,
    minLevel: 18,
    x: 35,
    y: 52,
    w: 28,
    h: 34,
    avatarLeft: 46,
    avatarTop: 70,
    energy: 8,
    muscle: 3,
    fitness: 1,
    xp: 13
  },
  {
    id: "bike",
    name: "Exercise Bike",
    icon: "BK",
    type: "bike",
    area: "Cardio",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 3,
    weightStep: 1,
    maxIntensity: 10,
    minLevel: 20,
    x: 67,
    y: 52,
    w: 28,
    h: 34,
    avatarLeft: 78,
    avatarTop: 69,
    energy: 6,
    muscle: 0,
    fitness: 3,
    xp: 11
  },
  {
    id: "dumbbell-curl",
    name: "Dumbbell Curl",
    icon: "DC",
    type: "dumbbell-curl",
    area: "Free Weights",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 15,
    weightStep: 2,
    baseMaxLift: 15,
    minLevel: 25,
    x: 3,
    y: 11,
    w: 30,
    h: 34,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 7,
    muscle: 2,
    fitness: 1,
    xp: 12
  },
  {
    id: "tricep-pushdown",
    name: "Tricep Pushdown",
    icon: "TP",
    type: "tricep-pushdown",
    area: "Cable Station",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 25,
    weightStep: 5,
    baseMaxLift: 25,
    minLevel: 30,
    x: 35,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 7,
    muscle: 2,
    fitness: 1,
    xp: 12
  },
  {
    id: "leg-extension",
    name: "Leg Extension",
    icon: "LE",
    type: "leg-extension",
    area: "Squat Zone",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 60,
    weightStep: 10,
    baseMaxLift: 60,
    minLevel: 35,
    x: 67,
    y: 11,
    w: 28,
    h: 34,
    avatarLeft: 78,
    avatarTop: 40,
    energy: 9,
    muscle: 3,
    fitness: 1,
    xp: 13
  },
  {
    id: "hack-squat",
    name: "Hack Squat Elite",
    icon: "HK",
    type: "squat",
    area: "Elite Strength Wing",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 220,
    weightStep: 20,
    baseMaxLift: 220,
    minLevel: 40,
    x: 4,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 12,
    muscle: 5,
    fitness: 1,
    xp: 20
  },
  {
    id: "assault-runner",
    name: "Assault Runner",
    icon: "AR",
    type: "treadmill",
    area: "Endurance Lab",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 4,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 42,
    x: 36,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 10,
    muscle: 1,
    fitness: 5,
    xp: 19
  },
  {
    id: "mma-heavy-bag",
    name: "MMA Heavy Bag",
    icon: "MMA",
    type: "bench",
    area: "Combat Pit",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 25,
    weightStep: 5,
    baseMaxLift: 120,
    minLevel: 45,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 36,
    energy: 11,
    muscle: 4,
    fitness: 3,
    xp: 21
  },
  {
    id: "viking-press",
    name: "Viking Press",
    icon: "VK",
    type: "overhead-press",
    area: "Elite Strength Wing",
    muscleGroup: "shoulders",
    weightable: true,
    defaultWeight: 55,
    weightStep: 5,
    baseMaxLift: 55,
    minLevel: 48,
    x: 4,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 66,
    energy: 12,
    muscle: 5,
    fitness: 1,
    xp: 22
  },
  {
    id: "ghd-bench",
    name: "GHD Station",
    icon: "GHD",
    type: "leg-curl",
    area: "Core & Posterior",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 15,
    weightStep: 5,
    baseMaxLift: 80,
    minLevel: 50,
    x: 36,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 68,
    energy: 10,
    muscle: 3,
    fitness: 4,
    xp: 20
  },
  {
    id: "wattbike",
    name: "WattBike Arena",
    icon: "WB",
    type: "bike",
    area: "Endurance Lab",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 4,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 52,
    x: 68,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 68,
    energy: 9,
    muscle: 1,
    fitness: 5,
    xp: 20
  },
  {
    id: "cable-fly",
    name: "Cable Fly Matrix",
    icon: "CF",
    type: "cable",
    area: "Sculpt Studio",
    muscleGroup: "chest",
    weightable: true,
    defaultWeight: 35,
    weightStep: 5,
    baseMaxLift: 35,
    minLevel: 55,
    x: 4,
    y: 68,
    w: 28,
    h: 26,
    avatarLeft: 14,
    avatarTop: 88,
    energy: 11,
    muscle: 5,
    fitness: 2,
    xp: 23
  },
  {
    id: "belt-squat",
    name: "Belt Squat System",
    icon: "BS",
    type: "leg-press",
    area: "Elite Strength Wing",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 260,
    weightStep: 25,
    baseMaxLift: 260,
    minLevel: 58,
    x: 36,
    y: 68,
    w: 28,
    h: 26,
    avatarLeft: 46,
    avatarTop: 88,
    energy: 13,
    muscle: 6,
    fitness: 1,
    xp: 24
  },
  {
    id: "plyo-arena",
    name: "Plyo Power Arena",
    icon: "PLY",
    type: "squat",
    area: "Explosive Training",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 20,
    weightStep: 5,
    baseMaxLift: 100,
    minLevel: 62,
    x: 68,
    y: 68,
    w: 28,
    h: 26,
    avatarLeft: 78,
    avatarTop: 88,
    energy: 12,
    muscle: 4,
    fitness: 5,
    xp: 24
  },
  {
    id: "curve-runner",
    name: "Curved Treadmill Pro",
    icon: "CR",
    type: "treadmill",
    area: "Endurance Lab",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 5,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 65,
    x: 4,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 11,
    muscle: 1,
    fitness: 6,
    xp: 23
  },
  {
    id: "rowerg-pro",
    name: "RowErg Pro",
    icon: "RG",
    type: "rowing",
    area: "Engine Room",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 5,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 68,
    x: 36,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 11,
    muscle: 2,
    fitness: 6,
    xp: 24
  },
  {
    id: "trap-bar",
    name: "Trap Bar Deadlift",
    icon: "TB",
    type: "deadlift",
    area: "Power Foundry",
    muscleGroup: "back",
    weightable: true,
    defaultWeight: 135,
    weightStep: 10,
    baseMaxLift: 135,
    minLevel: 72,
    x: 68,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 40,
    energy: 14,
    muscle: 7,
    fitness: 2,
    xp: 28
  },
  {
    id: "landmine-press",
    name: "Landmine Press Tower",
    icon: "LM",
    type: "overhead-press",
    area: "Power Foundry",
    muscleGroup: "shoulders",
    weightable: true,
    defaultWeight: 70,
    weightStep: 5,
    baseMaxLift: 70,
    minLevel: 76,
    x: 4,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 66,
    energy: 13,
    muscle: 6,
    fitness: 2,
    xp: 26
  },
  {
    id: "battle-ropes",
    name: "Battle Ropes Bay",
    icon: "BR",
    type: "cable",
    area: "Combat Pit",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 18,
    weightStep: 5,
    baseMaxLift: 90,
    minLevel: 80,
    x: 36,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 68,
    energy: 12,
    muscle: 5,
    fitness: 4,
    xp: 26
  },
  {
    id: "sled-track",
    name: "Sled Push Track",
    icon: "SD",
    type: "deadlift",
    area: "Explosive Training",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 90,
    weightStep: 10,
    baseMaxLift: 180,
    minLevel: 84,
    x: 68,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 68,
    energy: 15,
    muscle: 6,
    fitness: 3,
    xp: 30
  },
  {
    id: "cryo-lounge",
    name: "Cryo Recovery Lounge",
    icon: "CRY",
    type: "elliptical",
    area: "Premium Recovery",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 3,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 88,
    x: 4,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 36,
    energy: 10,
    muscle: 2,
    fitness: 7,
    xp: 28
  },
  {
    id: "ems-pod",
    name: "EMS Strength Pod",
    icon: "EMS",
    type: "leg-extension",
    area: "Future Lab",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 40,
    weightStep: 5,
    baseMaxLift: 80,
    minLevel: 92,
    x: 36,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 38,
    energy: 13,
    muscle: 7,
    fitness: 3,
    xp: 32
  },
  {
    id: "hrv-lounge",
    name: "HRV Bio Lounge",
    icon: "HRV",
    type: "rowing",
    area: "Premium Recovery",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 4,
    weightStep: 1,
    maxIntensity: 12,
    minLevel: 96,
    x: 68,
    y: 8,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 38,
    energy: 11,
    muscle: 2,
    fitness: 7,
    xp: 30
  },
  {
    id: "apex-monolith",
    name: "Apex Squat Monolith",
    icon: "AX",
    type: "squat",
    area: "Championship Deck",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 315,
    weightStep: 25,
    baseMaxLift: 315,
    minLevel: 100,
    x: 4,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 14,
    avatarTop: 66,
    energy: 16,
    muscle: 8,
    fitness: 2,
    xp: 36
  },
  {
    id: "cable-spider",
    name: "360 Cable Spider",
    icon: "SP",
    type: "cable",
    area: "Future Lab",
    muscleGroup: "arms",
    weightable: true,
    defaultWeight: 45,
    weightStep: 5,
    baseMaxLift: 45,
    minLevel: 105,
    x: 36,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 46,
    avatarTop: 68,
    energy: 14,
    muscle: 7,
    fitness: 3,
    xp: 34
  },
  {
    id: "titan-press",
    name: "Titan Leg Press",
    icon: "TT",
    type: "leg-press",
    area: "Championship Deck",
    muscleGroup: "legs",
    weightable: true,
    defaultWeight: 420,
    weightStep: 30,
    baseMaxLift: 420,
    minLevel: 110,
    x: 68,
    y: 38,
    w: 28,
    h: 28,
    avatarLeft: 78,
    avatarTop: 68,
    energy: 17,
    muscle: 9,
    fitness: 2,
    xp: 38
  },
  {
    id: "skyline-runner",
    name: "Skyline Incline Runner",
    icon: "SK",
    type: "treadmill",
    area: "Skyline Cardio",
    muscleGroup: "cardio",
    intensity: true,
    defaultWeight: 6,
    weightStep: 1,
    maxIntensity: 14,
    minLevel: 115,
    x: 4,
    y: 68,
    w: 28,
    h: 26,
    avatarLeft: 14,
    avatarTop: 88,
    energy: 13,
    muscle: 2,
    fitness: 8,
    xp: 35
  },
  {
    id: "infinity-rig",
    name: "Infinity Rig Finale",
    icon: "INF",
    type: "lat-pulldown",
    area: "Skyline Cardio",
    muscleGroup: "back",
    weightable: true,
    defaultWeight: 100,
    weightStep: 10,
    baseMaxLift: 100,
    minLevel: 120,
    x: 19,
    y: 68,
    w: 62,
    h: 26,
    avatarLeft: 52,
    avatarTop: 88,
    energy: 18,
    muscle: 10,
    fitness: 4,
    xp: 45
  }
];

function getWorkoutMachine(id) {
  return workoutMachines.find((machine) => machine.id === id);
}

const defaultAppearance = { ...startingState.player.appearance };
const defaultBodyStats = { ...startingState.player.bodyStats };

function normalizePlayerProfile() {
  const player = state.player;
  player.appearance = { ...defaultAppearance, ...(player.appearance || {}) };
  player.bodyStats = { ...defaultBodyStats, ...(player.bodyStats || {}) };
  if (!player.machineWeights || typeof player.machineWeights !== "object") {
    player.machineWeights = {};
  }
  if (!player.personalRecords || typeof player.personalRecords !== "object") {
    player.personalRecords = {};
  }
  for (const machine of workoutMachines) {
    if (player.machineWeights[machine.id] == null) {
      player.machineWeights[machine.id] = machine.defaultWeight;
    }
    if (player.personalRecords[machine.id] == null) {
      player.personalRecords[machine.id] = 0;
    }
  }
}

function getMachineWeight(machineId) {
  return state.player.machineWeights[machineId] ?? getWorkoutMachine(machineId)?.defaultWeight ?? 0;
}

function getMaxLift(machine) {
  if (machine.intensity) {
    const cardio = state.player.bodyStats.cardio || 0;
    return Math.min(machine.maxIntensity, 2 + Math.floor(cardio / 4) + Math.floor(state.player.fitness / 12) + Math.floor(state.player.level / 2));
  }
  if (!machine.weightable) return Infinity;
  const groupStrength = state.player.bodyStats[machine.muscleGroup] || 0;
  return machine.baseMaxLift + groupStrength * 8 + state.player.muscle * 3 + state.player.level * 10;
}

function canLiftWeight(machine, weight) {
  return weight <= getMaxLift(machine);
}

function getWeightLabel(machine, weight) {
  return machine.intensity ? `Level ${weight}` : `${weight} lbs`;
}

function changeMachineWeight(machineId, delta) {
  const machine = getWorkoutMachine(machineId);
  if (!machine) return;
  const current = getMachineWeight(machineId);
  const next = Math.max(machine.defaultWeight, current + delta * machine.weightStep);
  const max = machine.intensity ? machine.maxIntensity : getMaxLift(machine);

  if (next > max) {
    showAlertPopup("Not strong enough", "Build more muscle in this area before adding more weight.");
    return;
  }

  state.player.machineWeights[machineId] = next;
  saveGame();
  render();
}

function getWeightMultiplier(machine, weight) {
  const base = machine.defaultWeight;
  if (machine.intensity) {
    return 1 + (weight - base) * 0.12;
  }
  return 1 + (weight - base) / 80;
}

function applyBodyStatGains(machine, muscleGain, fitnessGain) {
  const stats = state.player.bodyStats;
  const group = machine.muscleGroup;
  if (group === "chest") {
    stats.chest += muscleGain;
  } else if (group === "back") {
    stats.back += muscleGain + fitnessGain * 0.35;
  } else if (group === "legs") {
    stats.legs += muscleGain + fitnessGain * 0.25;
  } else if (group === "arms") {
    stats.arms += muscleGain + fitnessGain * 0.2;
  } else if (group === "cardio") {
    stats.cardio += fitnessGain + muscleGain * 0.15;
  }
}

function getDerivedBodyMetrics() {
  const player = state.player;
  const stats = player.bodyStats;
  const totalMuscle = stats.chest + stats.back + stats.legs + stats.arms;
  const weightLbs = Math.round(player.weight);
  const bodyFat = Math.round(player.bodyFat);
  return {
    weightLbs,
    bodyFat,
    totalMuscle: Math.round(totalMuscle),
    strength: {
      chest: Math.round(stats.chest * 6 + player.muscle * 2),
      back: Math.round(stats.back * 6 + player.muscle * 2),
      legs: Math.round(stats.legs * 6 + player.muscle * 2),
      arms: Math.round(stats.arms * 6 + player.muscle * 2),
      cardio: Math.round(stats.cardio * 5 + player.fitness * 2)
    }
  };
}

function updatePersonalRecord(machineId, value) {
  const current = state.player.personalRecords[machineId] || 0;
  if (value > current) {
    state.player.personalRecords[machineId] = value;
    return true;
  }
  return false;
}

function showAlertPopup(title, message) {
  const existing = document.querySelector(".alert-popup-overlay");
  if (existing) existing.remove();

  const overlay = document.createElement("div");
  overlay.className = "alert-popup-overlay";
  overlay.innerHTML = `
    <div class="alert-popup" role="alertdialog" aria-modal="true">
      <h3>${title}</h3>
      <p>${message}</p>
      <button type="button" class="primary-button alert-popup-close">OK</button>
    </div>
  `;
  const close = () => overlay.remove();
  overlay.querySelector(".alert-popup-close").addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.body.append(overlay);
}

function buildCharacterPreviewMarkup() {
  const player = state.player;
  const appearance = player.appearance;
  const stats = player.bodyStats;
  
  // More realistic muscle scaling based on body stats, weight, and body fat
  const muscleFactor = (player.muscle + stats.chest + stats.back + stats.legs + stats.arms) / 5;
  const leannessFactor = (40 - player.bodyFat) / 35; // Lower body fat = more defined
  const weightFactor = (player.weight - 100) / 100; // Higher weight = more mass
  
  const scale = (value) => {
    const baseScale = 1 + (value / 50);
    const muscleScale = 1 + (muscleFactor / 30);
    const leannessScale = 0.9 + (leannessFactor * 0.2);
    const weightScale = 0.95 + (weightFactor * 0.15);
    return Math.min(1.8, Math.max(0.8, baseScale * muscleScale * leannessScale * weightScale));
  };

  const definition = Math.max(0, Math.min(1, leannessFactor * 0.8 + muscleFactor * 0.2));

  return `
    <div class="char-figure" style="--skin:${appearance.skin};--hair:${appearance.hair};--shirt:${appearance.shirt};--pants:${appearance.pants};--shoes:${appearance.shoes};--definition:${definition}">
      <div class="char-hair char-hair-${appearance.hairStyle}"></div>
      <div class="char-head"></div>
      <div class="char-neck" style="--muscle-scale:${scale(stats.chest * 0.3)}"></div>
      <div class="char-torso" style="--muscle-scale:${scale(stats.chest)};--definition:${definition}"></div>
      <div class="char-arm char-arm-left" style="--muscle-scale:${scale(stats.arms)};--definition:${definition}"></div>
      <div class="char-arm char-arm-right" style="--muscle-scale:${scale(stats.arms)};--definition:${definition}"></div>
      <div class="char-leg char-leg-left" style="--muscle-scale:${scale(stats.legs)};--definition:${definition}"></div>
      <div class="char-leg char-leg-right" style="--muscle-scale:${scale(stats.legs)};--definition:${definition}"></div>
      <div class="char-back" style="--muscle-scale:${scale(stats.back)};--definition:${definition}"></div>
    </div>
  `;
}

function renderCharacterModal() {
  if (!els.characterModal) return;
  const metrics = getDerivedBodyMetrics();
  const player = state.player;
  const appearance = player.appearance;

  if (els.characterPreview) {
    els.characterPreview.innerHTML = buildCharacterPreviewMarkup();
  }

  if (els.characterStats) {
    els.characterStats.innerHTML = `
      <h3>${player.name}</h3>
      <div class="char-stat-grid">
        <article><span>Weight</span><strong>${metrics.weightLbs} lbs</strong></article>
        <article><span>Body fat</span><strong>${metrics.bodyFat}%</strong></article>
        <article><span>Total muscle</span><strong>${metrics.totalMuscle}</strong></article>
        <article><span>Level</span><strong>${player.level}</strong></article>
      </div>
      <h4>Muscle strength</h4>
      <ul class="char-strength-list">
        <li><span>Chest</span><strong>${metrics.strength.chest}</strong><em>${Math.round(player.bodyStats.chest)} development</em></li>
        <li><span>Back</span><strong>${metrics.strength.back}</strong><em>${Math.round(player.bodyStats.back)} development</em></li>
        <li><span>Legs</span><strong>${metrics.strength.legs}</strong><em>${Math.round(player.bodyStats.legs)} development</em></li>
        <li><span>Arms</span><strong>${metrics.strength.arms}</strong><em>${Math.round(player.bodyStats.arms)} development</em></li>
        <li><span>Cardio</span><strong>${metrics.strength.cardio}</strong><em>${Math.round(player.bodyStats.cardio)} development</em></li>
      </ul>
      <h4>Personal records</h4>
      <ul class="char-pr-list">
        ${workoutMachines.map((machine) => {
          const pr = player.personalRecords[machine.id] || 0;
          const label = pr > 0 ? getWeightLabel(machine, pr) : "—";
          return `<li><span>${machine.name}</span><strong>${label}</strong></li>`;
        }).join("")}
      </ul>
    `;
  }

  if (els.characterCustomize) {
    els.characterCustomize.innerHTML = `
      <label>Skin <input type="color" data-appearance="skin" value="${appearance.skin}"></label>
      <label>Hair <input type="color" data-appearance="hair" value="${appearance.hair}"></label>
      <label>Shirt <input type="color" data-appearance="shirt" value="${appearance.shirt}"></label>
      <label>Pants <input type="color" data-appearance="pants" value="${appearance.pants}"></label>
      <label>Shoes <input type="color" data-appearance="shoes" value="${appearance.shoes}"></label>
      <label>Hair style
        <select data-appearance="hairStyle">
          <option value="short" ${appearance.hairStyle === "short" ? "selected" : ""}>Short</option>
          <option value="buzz" ${appearance.hairStyle === "buzz" ? "selected" : ""}>Buzz cut</option>
          <option value="long" ${appearance.hairStyle === "long" ? "selected" : ""}>Long</option>
        </select>
      </label>
    `;

    els.characterCustomize.querySelectorAll("[data-appearance]").forEach((input) => {
      input.addEventListener("input", (event) => {
        const key = event.target.dataset.appearance;
        player.appearance[key] = event.target.value;
        saveGame();
        renderCharacterModal();
      });
    });
  }
}

function openCharacterModal() {
  if (!els.characterModal) return;
  renderCharacterModal();
  els.characterModal.classList.remove("hidden");
}

function closeCharacterModal() {
  els.characterModal?.classList.add("hidden");
}

function openSettingsModal() {
  if (!els.settingsModal) return;
  if (els.settingsEmail) els.settingsEmail.textContent = state.user ? state.user.email : "Not logged in";
  els.settingsModal.classList.remove("hidden");
}

function closeSettingsModal() {
  els.settingsModal?.classList.add("hidden");
}

function logout() {
  console.log("[Auth] Log out clicked", { fn: "logout" });
  hideTutorial({ markComplete: false, trigger: "logout-button" });
  auth.signOut().then(() => {
    closeSettingsModal();
    resetGlobalArrays();
    Object.assign(state, JSON.parse(JSON.stringify(startingState)));
    state.rebirths = 0;
    state.user = null;
    state.tutorialComplete = false;
    state.tutorialProgress = defaultTutorialProgress();
    state.ownerActiveBuffs = [];
    state.potionCooldowns = {};
    state.ownerPotionCooldowns = {};
    state.currentFloor = 1;
    state.playerCurrentFloor = 1;
    state.log = ["You opened Iron District with cheap mirrors, old plates, and a very brave dream."];
    console.log("[Auth] Log out successful — state cleared, auth overlay will show via onAuthStateChanged");
  }).catch((error) => {
    addLog("Logout failed: " + error.message);
    console.error("[Auth] Log out failed:", error);
  });
}

function resetGame() {
  if (!confirm("Are you sure you want to reset all progress? This cannot be undone.")) return;
  const user = auth.currentUser;
  if (user) {
    db.collection("users").doc(user.uid).delete().then(() => {
      resetGlobalArrays();
      Object.assign(state, JSON.parse(JSON.stringify(startingState)));
      state.rebirths = 0;
      state.user = { uid: user.uid, email: user.email };
      state.tutorialComplete = false;
      state.tutorialProgress = defaultTutorialProgress();
      state.ownerActiveBuffs = [];
      state.potionCooldowns = {};
      state.ownerPotionCooldowns = {};
      state.currentFloor = 1;
      state.playerCurrentFloor = 1;
      state.log = ["You opened Iron District with cheap mirrors, old plates, and a very brave dream."];
      normalizeState();
      saveGame();
      render();
    }).catch((error) => {
      addLog("Reset failed: " + error.message);
    });
  } else {
    location.reload();
  }
}

// Tutorial system — signup always starts Owner Mode; Player Mode unlocks mid-tutorial
const tutorialSteps = {
  owner: [
    {
      title: "Welcome to Gym Tycoon!",
      text: "You're the new owner of your own gym. Let's learn how to turn it into a fitness empire!",
      highlight: null
    },
    {
      title: "Open Each Day",
      text: "Tap Open Next Day to earn money from members. Watch costs — you pay daily for staff and equipment!",
      highlight: "newDayButton"
    },
    {
      title: "Manage Your Gym",
      text: "Use the tabs on the right to buy upgrades, hire staff, and grow your gym. Better gear pulls in more members!",
      highlight: "upgradesPanel"
    },
    {
      title: "Open the Social Feed",
      text: "Click Social on the right to open your Social Feed. New posts show up over time, and your gym can build a following.",
      tab: "social",
      highlight: "socialTabButton"
    },
    {
      title: "Followers Matter",
      text: "Followers are your gym's reach. More followers can boost daily growth and income in Owner Mode — popularity turns into customers.",
      tab: "social",
      highlight: "socialFollowerCount"
    },
    {
      title: "Posting & Activity",
      text: "Write a post (or use Quick Post) to share updates. Posts can gain followers, and you can like and comment on other accounts in your feed.",
      tab: "social",
      highlight: "socialPostButton"
    },
    {
      title: "Notifications & Comments",
      text: "Use Feed and Notifications to swap views. Notifications shows new posts since you last checked — open it to catch up, then clear when you're done.",
      tab: "social",
      highlight: "socialSubtabNotifications"
    },
    {
      title: "Viral & Influencer Events",
      text: "Big moments happen sometimes: viral clips and influencer visits can create huge posts and follower bursts. When you see a spike, check Social to see what happened.",
      tab: "social",
      highlight: "socialTabButton"
    },
    {
      title: "Switch Floors",
      text: "Use the 1F–6F buttons above the gym floor to swap floors. Higher floors hold more advanced rooms and upgrades as you progress and rebirth.",
      highlight: "floorControls"
    },
    {
      title: "Customer Requests",
      text: "Sometimes your members will request a specific upgrade level. Check Customer Feedback in the Upgrades tab to see what they want.",
      highlight: "customerRequestPanel"
    },
    {
      title: "Complete For Rewards",
      text: "Meet the requested level before it refreshes to earn bonus reputation, gems, and a short income boost. Harder requests pay more.",
      highlight: "customerRequestPanel"
    },
    {
      title: "Set Your Price",
      text: "Adjust membership price in the Staff tab. Higher prices earn more per member, but you may lose members.",
      highlight: "staffPanel"
    },
    {
      title: "Watch Your Reputation",
      text: "Reputation attracts members. Keep equipment upgraded and your gym sharp to climb the ranks!",
      highlight: "repStat"
    },
    {
      title: "Expand Your Empire",
      text: "Build a successful gym, then rebirth and open a chain of locations across the city!",
      highlight: "rebirthPanel"
    },
    {
      type: "playerPromo",
      title: "Meet Player Mode",
      text: "You can also step onto the gym floor and train as an athlete — a whole second way to play!",
      promoTitle: "Want to train your own character too?",
      promoBody: "Switch to Player Mode to build muscle, level up, and become the strongest athlete in the gym.",
      highlight: null
    },
    {
      type: "modeSwitchFinale",
      title: "Congratulations, Owner!",
      text: "You've mastered running a gym. Keep opening days, upgrading smart, and building your empire — the city is yours!",
      highlight: "modeSwitchButton"
    }
  ],
  player: [
    {
      title: "Welcome to Player Mode!",
      text: "Time to train! You'll build muscle, raise stats, and level up your lifter on the gym floor.",
      highlight: null
    },
    {
      title: "Open the Social Feed",
      text: "Click Social on the right to open your Social Feed. You have your own athlete account, and the gym world posts around you.",
      tab: "social",
      highlight: "socialTabButton"
    },
    {
      title: "Followers = Clout",
      text: "Followers track your athlete's clout. Posting and training-related updates can grow it over time, and you'll see other gyms, rivals, and influencers in your feed.",
      tab: "social",
      highlight: "socialFollowerCount"
    },
    {
      title: "Post About Training",
      text: "Use Post to write something, or Quick Post to share an instant training update. More activity means more chances to gain followers.",
      tab: "social",
      highlight: "socialQuickPostButton"
    },
    {
      title: "Notifications & Comments",
      text: "Use Notifications to catch new posts, then jump back to Feed to like and comment. Your comments show up instantly under the post.",
      tab: "social",
      highlight: "socialSubtabNotifications"
    },
    {
      title: "Train on the Floor",
      text: "Click a machine to select it, then click the floor to start reps. Each machine targets different muscles!",
      highlight: "floor"
    },
    {
      title: "Change Gym Floors",
      text: "Tap the 1F–8F buttons above the gym floor to move between floors. Higher floors have stronger machines — leveling up unlocks better equipment and faster progression.",
      highlight: "playerFloorControls"
    },
    {
      title: "Muscle & Stats",
      text: "Your Muscle stat grows as you train. Watch the top bar — cash, muscle, energy, and level all track your progress.",
      highlight: "membersStat"
    },
    {
      title: "Energy Management",
      text: "Every rep costs energy. Run out and you'll auto-dismount. Use Rest Day or potions to recover and keep grinding!",
      highlight: "trainPanel"
    },
    {
      title: "Level Up",
      text: "Training fills your XP bar. Leveling up boosts gains and refills energy — that's your main progression loop!",
      highlight: "playerXpBar"
    },
    {
      title: "Boosts & Shop",
      text: "Spend gems on boosts for energy savings, muscle and XP multipliers, and more. Stack them for big training windows!",
      highlight: "shopPanel"
    },
    {
      title: "Diet & Growth",
      text: "Food fuels your body. Bulk for muscle, cut for fitness, and manage calories to maximize growth over time.",
      highlight: "foodPanel"
    },
    {
      title: "Your Character",
      text: "Open My Character to see stats, PRs, and customize your look. Your physique evolves as you get stronger!",
      highlight: "characterBtn"
    },
    {
      type: "modeSwitchFinale",
      title: "You're Built Different!",
      text: "You've learned training, stats, muscle growth, and leveling. Now stack gains and chase your strongest self!",
      highlight: "modeSwitchButton"
    }
  ]
};

let tutorialStepIndex = 0;
let tutorialMode = null;
let isTutorialVisible = false;
let handlingNewSignupTutorial = false;
let tutorialSpotlightElement = null;

function defaultTutorialProgress() {
  return { owner: false, player: false };
}

function normalizeTutorialProgress() {
  if (!state.tutorialProgress || typeof state.tutorialProgress !== "object") {
    state.tutorialProgress = defaultTutorialProgress();
  }
  if (typeof state.tutorialProgress.owner !== "boolean") {
    state.tutorialProgress.owner = false;
  }
  if (typeof state.tutorialProgress.player !== "boolean") {
    state.tutorialProgress.player = false;
  }
  if (state.tutorialComplete === true) {
    if (!state.tutorialProgress.owner) state.tutorialProgress.owner = true;
    if (!state.tutorialProgress.player) state.tutorialProgress.player = true;
  }
  state.tutorialComplete = state.tutorialProgress.owner;
  delete state.tutorialCompleted;
}

function isTutorialModeComplete(mode) {
  normalizeTutorialProgress();
  return Boolean(state.tutorialProgress[mode]);
}

function markTutorialModeComplete(mode) {
  normalizeTutorialProgress();
  state.tutorialProgress[mode] = true;
  state.tutorialComplete = state.tutorialProgress.owner;
  saveGame();
}

function logTutorialEvent(message, details = {}) {
  normalizeTutorialProgress();
  console.log(`[Tutorial] ${message}`, {
    ...details,
    tutorialProgress: state.tutorialProgress,
    tutorialComplete: state.tutorialComplete,
    isTutorialVisible
  });
}

function showAuthOverlay(trigger) {
  console.log("[Auth] Showing sign-in overlay", { trigger, fn: "showAuthOverlay" });
  hideTutorial({ markComplete: false, trigger: "before-auth-overlay" });
  document.body.classList.add("onboarding-active");
  document.body.classList.remove("tutorial-active");
  if (els.onboarding) els.onboarding.classList.remove("hidden");
  if (els.signupStep) els.signupStep.classList.remove("hidden");
}

function hideAuthOverlay(trigger) {
  console.log("[Auth] Hiding sign-in overlay", { trigger, fn: "hideAuthOverlay" });
  document.body.classList.remove("onboarding-active");
  if (els.onboarding) els.onboarding.classList.add("hidden");
}

function startTutorial(reason, source, mode) {
  logTutorialEvent("Starting tutorial", { reason, source, fn: "startTutorial", mode });
  if (!els.newTutorialOverlay) {
    console.error("[Tutorial] Cannot start — #newTutorialOverlay missing", { reason, source });
    return;
  }

  hideAuthOverlay("start-tutorial");
  clearTutorialSpotlight();
  tutorialMode = mode || "owner";
  tutorialStepIndex = 0;
  isTutorialVisible = true;
  document.body.classList.add("tutorial-active");
  document.body.classList.remove("onboarding-active");
  els.newTutorialOverlay.classList.remove("hidden");
  els.newTutorialOverlay.classList.add("tutorial-visible");
  renderTutorialStep();
}

function clearTutorialSpotlight() {
  if (tutorialSpotlightElement) {
    tutorialSpotlightElement.classList.remove("tutorial-spotlight");
    tutorialSpotlightElement = null;
  }
  document.querySelectorAll(".tutorial-highlighted").forEach((element) => {
    element.classList.remove("tutorial-highlighted");
  });
}

function applyTutorialSpotlight(elementId) {
  const element = document.getElementById(elementId);
  if (!element) return;
  element.classList.add("tutorial-spotlight");
  tutorialSpotlightElement = element;
  element.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
}

function getModeSwitchFinaleCopy() {
  const switchLabel = els.modeSwitch ? els.modeSwitch.textContent.trim() : "the mode button";
  if (tutorialMode === "owner") {
    const pointer = `Tap <strong>${switchLabel}</strong> in the top bar (next to Settings) to try Player Mode anytime.`;
    return {
      eyebrow: "Tutorial complete",
      summaryHtml: `
        <div class="tutorial-mode-grid">
          <article class="tutorial-mode-card is-active">
            <span class="tutorial-mode-badge">You are here</span>
            <strong>Owner Mode</strong>
            <p>Run the gym, earn cash, hire staff, rebirth, and build your chain.</p>
          </article>
          <article class="tutorial-mode-card">
            <strong>Player Mode</strong>
            <p>Train on the floor, grow muscle, level up, and customize your athlete.</p>
          </article>
        </div>
        <p class="tutorial-mode-pointer">${pointer} Swap freely whenever you want a new challenge!</p>
      `
    };
  }
  const pointer = `Tap <strong>${switchLabel}</strong> in the top bar (next to Settings) to return to Owner Mode anytime.`;
  return {
    eyebrow: "Tutorial complete",
    summaryHtml: `
      <div class="tutorial-mode-grid">
        <article class="tutorial-mode-card">
          <strong>Owner Mode</strong>
          <p>Run the gym, earn cash, hire staff, rebirth, and expand your empire.</p>
        </article>
        <article class="tutorial-mode-card is-active">
          <span class="tutorial-mode-badge">You are here</span>
          <strong>Player Mode</strong>
          <p>Train, build stats, level up, shop boosts, and chase your strongest build.</p>
        </article>
      </div>
      <p class="tutorial-mode-pointer">${pointer} Explore both modes and push your progress!</p>
    `
  };
}

function hideTutorial({ markComplete = true, trigger = "unknown", mode = tutorialMode } = {}) {
  logTutorialEvent("Hiding tutorial", { trigger, markComplete, mode, fn: "hideTutorial" });
  clearTutorialSpotlight();
  if (els.newTutorialOverlay) {
    els.newTutorialOverlay.classList.add("hidden");
    els.newTutorialOverlay.classList.remove("tutorial-visible");
  }
  isTutorialVisible = false;
  document.body.classList.remove("tutorial-active");
  if (els.tutorialPromoCard) els.tutorialPromoCard.classList.add("hidden");
  if (els.newTutorialTryPlayer) els.newTutorialTryPlayer.classList.add("hidden");
  if (els.newTutorialHighlight) {
    els.newTutorialHighlight.innerHTML = "";
    els.newTutorialHighlight.classList.add("hidden");
  }
  if (markComplete && mode) {
    markTutorialModeComplete(mode);
  }
  render();
  setupPlayerFloorControls();
}

function activateTab(tabName) {
  const targetTab = document.querySelector(`.tabs .tab[data-tab="${tabName}"]`);
  const targetPanel = document.getElementById(`${tabName}Panel`);
  if (!targetTab || !targetPanel) return false;
  document.querySelectorAll(".tabs .tab").forEach((tab) => tab.classList.remove("active"));
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.remove("active"));
  targetTab.classList.add("active");
  targetPanel.classList.add("active");
  return true;
}

function renderTutorialStep() {
  const steps = tutorialSteps[tutorialMode];
  if (!steps || !steps[tutorialStepIndex]) return;

  clearTutorialSpotlight();

  const step = steps[tutorialStepIndex];
  const isPromo = step.type === "playerPromo";
  const isModeSwitchFinale = step.type === "modeSwitchFinale";
  const isLast = tutorialStepIndex === steps.length - 1;
  const finaleCopy = isModeSwitchFinale ? getModeSwitchFinaleCopy() : null;

  if (els.newTutorialEyebrow) {
    if (finaleCopy) {
      els.newTutorialEyebrow.textContent = finaleCopy.eyebrow;
    } else {
      els.newTutorialEyebrow.textContent = tutorialMode === "player" ? "Player Mode" : "Owner Mode";
    }
  }
  if (els.newTutorialTitle) els.newTutorialTitle.textContent = step.title;
  if (els.newTutorialText) {
    let finaleText = step.text;
    if (isModeSwitchFinale) {
      finaleText += " You can freely swap between modes anytime — explore both paths and keep progressing!";
    }
    els.newTutorialText.textContent = finaleText;
  }

  if (els.tutorialPromoCard) {
    els.tutorialPromoCard.classList.toggle("hidden", !isPromo);
  }
  if (isPromo) {
    if (els.tutorialPromoTitle) els.tutorialPromoTitle.textContent = step.promoTitle || "";
    if (els.tutorialPromoBody) els.tutorialPromoBody.textContent = step.promoBody || "";
  }

  if (els.newTutorialTryPlayer) {
    els.newTutorialTryPlayer.classList.toggle("hidden", !(isPromo && tutorialMode === "owner"));
  }

  if (els.newTutorialSteps) {
    els.newTutorialSteps.innerHTML = steps
      .map((_, index) => `<span class="tutorial-step ${index === tutorialStepIndex ? "active" : ""}">${index + 1}</span>`)
      .join("");
  }

  if (els.newTutorialBack) els.newTutorialBack.disabled = tutorialStepIndex === 0;
  if (els.newTutorialNext) {
    if (isPromo) {
      els.newTutorialNext.textContent = "Continue as Owner";
    } else if (isModeSwitchFinale) {
      els.newTutorialNext.textContent = "Start Playing!";
    } else {
      els.newTutorialNext.textContent = isLast ? "Next" : "Next";
    }
  }

  if (els.newTutorialHighlight) {
    if (isModeSwitchFinale && finaleCopy) {
      els.newTutorialHighlight.classList.remove("hidden");
      els.newTutorialHighlight.innerHTML = finaleCopy.summaryHtml;
    } else {
      els.newTutorialHighlight.innerHTML = "";
      els.newTutorialHighlight.classList.toggle("hidden", isPromo || !step.highlight);
    }
  }

  if (step.tab) {
    activateTab(step.tab);
  }

  if (isModeSwitchFinale && step.highlight) {
    applyTutorialSpotlight(step.highlight);
  } else if (step.highlight && !isPromo) {
    const element = document.getElementById(step.highlight);
    if (element) {
      element.classList.add("tutorial-highlighted");
      setTimeout(() => element.classList.remove("tutorial-highlighted"), 2000);
    }
  }
}

function switchToPlayerModeForTutorial(source) {
  logTutorialEvent("Switching to Player Mode from tutorial", { source, fn: "switchToPlayerModeForTutorial" });
  markTutorialModeComplete("owner");
  state.gameMode = "player";
  if (!state.player.name || state.player.name === "Rookie Lifter") {
    state.player.name = state.gymName ? `${state.gymName} Lifter` : "Rookie Lifter";
  }
  if (state.player.activeMachine) {
    state.player.activeMachine = null;
  }
  addLog("Switched to Player Mode — time to train!");
  saveGame();
  render();
  setupPlayerFloorControls();
}

function tryPlayerModeFromTutorial() {
  switchToPlayerModeForTutorial("try-player-mode-button");
  startTutorial("player-from-owner-promo", "newTutorialTryPlayer-click", "player");
}

function nextTutorialStep() {
  const steps = tutorialSteps[tutorialMode];
  if (tutorialStepIndex < steps.length - 1) {
    tutorialStepIndex += 1;
    renderTutorialStep();
  } else {
    hideTutorial({ markComplete: true, trigger: "tutorial-finish-button" });
  }
}

function prevTutorialStep() {
  if (tutorialStepIndex > 0) {
    tutorialStepIndex -= 1;
    renderTutorialStep();
  }
}

function skipTutorial() {
  hideTutorial({ markComplete: true, trigger: "tutorial-skip-button" });
}

function replayTutorial(source = "replayTutorialButton") {
  const mode = state.gameMode === "player" ? "player" : "owner";
  startTutorial("replay", source, mode);
}

const playerActions = [
  {
    id: "rest",
    name: "Rest Day",
    icon: "REST",
    description: "Recover energy, earn $15 sponsor cash, and advance the day.",
    energy: -55,
    muscle: 0,
    fitness: 1,
    xp: 4,
    cash: -15
  }
];

const playerPotions = [
  {
    id: "energy-boost",
    name: "Energy Drink",
    icon: "⚡",
    gemCost: 32,
    durationMs: 5 * 60 * 1000,
    description: "5 min: Lighten energy cost on every rep.",
    effects: { energyCostReduction: 0.5 }
  },
  {
    id: "muscle-boost",
    name: "Protein Shake",
    icon: "💪",
    gemCost: 38,
    durationMs: 5 * 60 * 1000,
    description: "5 min: Double muscle gains from lifts.",
    effects: { muscleMultiplier: 2 }
  },
  {
    id: "xp-boost",
    name: "Pre-Workout",
    icon: "⭐",
    gemCost: 44,
    durationMs: 5 * 60 * 1000,
    description: "5 min: Double XP from training.",
    effects: { xpMultiplier: 2 }
  },
  {
    id: "instant-energy",
    name: "Energy Refill",
    icon: "🔋",
    gemCost: 22,
    durationMs: 0,
    instant: true,
    description: "Instant: Restore 50 energy.",
    effects: { energyRestore: 50 }
  },
  {
    id: "electrolyte",
    name: "Electrolyte Mix",
    icon: "💧",
    gemCost: 34,
    durationMs: 5 * 60 * 1000,
    description: "5 min: +35% fitness from training.",
    effects: { fitnessMultiplier: 1.35 }
  },
  {
    id: "creatine-stack",
    name: "Creatine Stack",
    icon: "🏋",
    gemCost: 34,
    durationMs: 5 * 60 * 1000,
    description: "5 min: +35% muscle from training.",
    effects: { muscleMultiplier: 1.35 }
  },
  {
    id: "bcaa-surge",
    name: "BCAA Surge",
    icon: "🥤",
    gemCost: 30,
    durationMs: 5 * 60 * 1000,
    description: "5 min: +1 muscle and +1 fitness baked into every rep.",
    effects: { muscleFlat: 1, fitnessFlat: 1 }
  },
  {
    id: "focused-session",
    name: "Focused Session",
    icon: "🎯",
    gemCost: 42,
    durationMs: 5 * 60 * 1000,
    description: "5 min: +25% XP and +15% muscle per rep.",
    effects: { xpMultiplier: 1.25, muscleMultiplier: 1.15 }
  },
  {
    id: "second-wind",
    name: "Second Wind",
    icon: "🌬",
    gemCost: 28,
    durationMs: 5 * 60 * 1000,
    description: "5 min: +25 max energy; restores a chunk when you pop it.",
    effects: { energyCapBonus: 25 }
  }
];

/** Player Shop: instant grab-and-go items paid with training cash (no cooldown). */
const playerCashItems = [
  {
    id: "sports-drink",
    name: "Sports Drink",
    icon: "🧴",
    cashCost: 12,
    description: "Cold bottle from the cooler. +15 energy.",
    effects: { energyRestore: 15 }
  },
  {
    id: "protein-snack",
    name: "Protein Snack",
    icon: "🥜",
    cashCost: 18,
    description: "Sponsor sample at the desk. +2 muscle.",
    effects: { muscle: 2 }
  },
  {
    id: "banana-bunch",
    name: "Banana",
    icon: "🍌",
    cashCost: 6,
    description: "Quick carbs before cardio. +8 energy, +1 fitness.",
    effects: { energyRestore: 8, fitness: 1 }
  },
  {
    id: "training-log",
    name: "Training Log",
    icon: "📓",
    cashCost: 22,
    description: "Coach tips on paper. +35 XP.",
    effects: { xp: 35 }
  }
];

const ownerPotions = [
  {
    id: "income-boost",
    name: "Income Surge",
    icon: "$$$",
    gemCost: 12,
    durationMs: 90 * 1000,
    description: "90s: +40% income from members and upgrades.",
    effects: { incomeMultiplier: 1.4 }
  },
  {
    id: "customer-rush",
    name: "Customer Rush",
    icon: "CROWD",
    gemCost: 12,
    durationMs: 90 * 1000,
    description: "90s: +35% member growth and reputation gains.",
    effects: { memberMultiplier: 1.35, repMultiplier: 1.35 }
  },
  {
    id: "reputation-surge",
    name: "Reputation Surge",
    icon: "STAR",
    gemCost: 10,
    durationMs: 90 * 1000,
    description: "90s: +50% reputation gains from all sources.",
    effects: { repMultiplier: 1.5 }
  },
  {
    id: "cost-cutter",
    name: "Cost Cutter",
    icon: "SCISS",
    gemCost: 8,
    durationMs: 90 * 1000,
    description: "90s: Reduce operating costs by 25%.",
    effects: { costReduction: 0.25 }
  },
  {
    id: "mega-profit",
    name: "Mega Profit",
    icon: "MEGA",
    gemCost: 28,
    durationMs: 90 * 1000,
    description: "90s: +60% income, +30% members, and 20% cost cut.",
    effects: { incomeMultiplier: 1.6, memberMultiplier: 1.3, costReduction: 0.2 }
  },
  {
    id: "steady-books",
    name: "Steady Books",
    icon: "LED",
    gemCost: 14,
    durationMs: 2 * 60 * 1000,
    description: "2 min: +20% daily income without touching costs.",
    effects: { incomeMultiplier: 1.2 }
  },
  {
    id: "trial-blitz",
    name: "Trial Week Blitz",
    icon: "NEW",
    gemCost: 14,
    description: "2 min: +25% member growth from foot traffic.",
    durationMs: 2 * 60 * 1000,
    effects: { memberMultiplier: 1.25 }
  },
  {
    id: "lean-ledger",
    name: "Lean Ledger",
    icon: "CUT",
    gemCost: 11,
    durationMs: 2 * 60 * 1000,
    description: "2 min: Trim about 15% off operating costs.",
    effects: { costReduction: 0.15 }
  },
  {
    id: "vip-spotlight",
    name: "VIP Spotlight",
    icon: "VIP",
    gemCost: 16,
    durationMs: 90 * 1000,
    description: "90s: +40% reputation gains on good days.",
    effects: { repMultiplier: 1.4 }
  },
  {
    id: "double-shift",
    name: "Double Shift",
    icon: "RUN",
    gemCost: 19,
    durationMs: 90 * 1000,
    description: "90s: +15% income and +20% member pull.",
    effects: { incomeMultiplier: 1.15, memberMultiplier: 1.2 }
  }
];

function pruneExpiredBuffs() {
  if (!state.player?.activeBuffs) return false;
  const now = Date.now();
  const before = state.player.activeBuffs.length;
  const expired = state.player.activeBuffs.filter((buff) => buff.expiresAt <= now);
  for (const buff of expired) {
    if (buff.potionId && buff.lastUsed) {
      state.potionCooldowns[buff.potionId] = buff.lastUsed;
    }
  }
  state.player.activeBuffs = state.player.activeBuffs.filter((buff) => buff.expiresAt > now);
  return state.player.activeBuffs.length !== before;
}

function pruneExpiredOwnerBuffs() {
  if (!state.ownerActiveBuffs) return false;
  const now = Date.now();
  const before = state.ownerActiveBuffs.length;
  const expired = state.ownerActiveBuffs.filter((buff) => buff.expiresAt <= now);
  for (const buff of expired) {
    if (buff.potionId && buff.lastUsed) {
      state.ownerPotionCooldowns[buff.potionId] = buff.lastUsed;
    }
  }
  state.ownerActiveBuffs = state.ownerActiveBuffs.filter((buff) => buff.expiresAt > now);
  return state.ownerActiveBuffs.length !== before;
}

function getBuffModifiers() {
  pruneExpiredBuffs();
  const mods = {
    energyCapBonus: 0,
    energyDiscount: 0,
    muscleMultiplier: 1,
    fitnessMultiplier: 1,
    xpMultiplier: 1,
    muscleFlat: 0,
    fitnessFlat: 0
  };

  for (const buff of state.player.activeBuffs || []) {
    const effects = buff.effects || {};
    mods.energyCapBonus += effects.energyCapBonus || 0;
    mods.energyDiscount += effects.energyDiscount || 0;
    if (effects.energyCostReduction) {
      mods.energyDiscount += Math.round(10 * effects.energyCostReduction);
    }
    mods.muscleMultiplier *= effects.muscleMultiplier || 1;
    mods.fitnessMultiplier *= effects.fitnessMultiplier || 1;
    mods.xpMultiplier *= effects.xpMultiplier || 1;
    mods.muscleFlat += effects.muscleFlat || 0;
    mods.fitnessFlat += effects.fitnessFlat || 0;
  }

  return mods;
}

const MAX_OWNER_ACTIVE_BUFFS = 3;

function getOwnerBuffModifiers() {
  pruneExpiredOwnerBuffs();
  const mods = {
    incomeMultiplier: 1,
    memberMultiplier: 1,
    repMultiplier: 1,
    costReduction: 0
  };

  const buffs = (state.ownerActiveBuffs || []).slice(0, MAX_OWNER_ACTIVE_BUFFS);
  for (const buff of buffs) {
    const effects = buff.effects || {};
    mods.incomeMultiplier *= effects.incomeMultiplier || 1;
    mods.memberMultiplier *= effects.memberMultiplier || 1;
    mods.repMultiplier *= effects.repMultiplier || 1;
    mods.costReduction += effects.costReduction || 0;
  }

  mods.costReduction = Math.min(mods.costReduction, 0.35);

  return mods;
}

function getPlayerMaxEnergy() {
  return 100 + getBuffModifiers().energyCapBonus;
}

function getRepEnergyCost(machine) {
  const discount = getBuffModifiers().energyDiscount;
  return Math.max(1, machine.energy - discount);
}

function formatBuffTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function getPotionById(id) {
  return playerPotions.find((potion) => potion.id === id);
}

function getOwnerPotionById(id) {
  return ownerPotions.find((potion) => potion.id === id);
}

async function buyOwnerPotion(potion) {
  const cooldownMs = 5 * 60 * 60 * 1000; // 5 hours

  const existingBuff = state.ownerActiveBuffs.find((buff) => buff.potionId === potion.id);
  const lastUsed = existingBuff?.lastUsed || state.ownerPotionCooldowns[potion.id];
  if (lastUsed && Date.now() - lastUsed < cooldownMs) {
    const remainingMinutes = Math.ceil((cooldownMs - (Date.now() - lastUsed)) / 60000);
    addLog(`${potion.name} is on cooldown. Wait ${remainingMinutes} minutes.`);
    return;
  }

  if (state.gems < potion.gemCost) {
    addLog(`Not enough gems for ${potion.name}.`);
    return;
  }

  const serverCooldowns = await serverCheckPotionCooldowns("owner");
  const serverInfo = serverCooldowns[potion.id];
  if (serverInfo && serverInfo.remainingMs > 0) {
    const remainingMinutes = Math.ceil(serverInfo.remainingMs / 60000);
    addLog(`${potion.name} is on server cooldown. Wait ${remainingMinutes} minutes.`);
    state.ownerPotionCooldowns[potion.id] = serverInfo.usedAt;
    saveGame();
    render();
    return;
  }

  state.gems -= potion.gemCost;
  const now = Date.now();
  const expiresAt = now + potion.durationMs;
  state.ownerPotionCooldowns[potion.id] = now;
  const existing = state.ownerActiveBuffs.find((buff) => buff.potionId === potion.id);
  if (existing) {
    existing.expiresAt = expiresAt;
    existing.lastUsed = now;
  } else if (state.ownerActiveBuffs.length < MAX_OWNER_ACTIVE_BUFFS) {
    state.ownerActiveBuffs.push({
      potionId: potion.id,
      name: potion.name,
      expiresAt,
      lastUsed: now,
      effects: { ...potion.effects }
    });
  } else {
    addLog(`Max active boosts reached (${MAX_OWNER_ACTIVE_BUFFS}). Wait for one to expire.`);
    state.gems += potion.gemCost;
    return;
  }
  addLog(`Used ${potion.name} for 5 minutes.`);
  serverRecordPotionUse(potion.id, "owner", cooldownMs);
  saveGame();
  render();
}

async function buyPotion(potion) {
  const player = state.player;
  const cooldownMs = 5 * 60 * 60 * 1000; // 5 hours

  const existingBuff = player.activeBuffs.find((buff) => buff.potionId === potion.id);
  const lastUsed = existingBuff?.lastUsed || state.potionCooldowns[potion.id];
  if (lastUsed && Date.now() - lastUsed < cooldownMs) {
    const remainingMinutes = Math.ceil((cooldownMs - (Date.now() - lastUsed)) / 60000);
    addLog(`${potion.name} is on cooldown. Wait ${remainingMinutes} minutes.`);
    return;
  }

  if (state.gems < potion.gemCost) {
    addLog(`Not enough gems for ${potion.name}.`);
    return;
  }

  const serverCooldowns = await serverCheckPotionCooldowns("player");
  const serverInfo = serverCooldowns[potion.id];
  if (serverInfo && serverInfo.remainingMs > 0) {
    const remainingMinutes = Math.ceil(serverInfo.remainingMs / 60000);
    addLog(`${potion.name} is on server cooldown. Wait ${remainingMinutes} minutes.`);
    state.potionCooldowns[potion.id] = serverInfo.usedAt;
    saveGame();
    render();
    return;
  }

  state.gems -= potion.gemCost;

  if (potion.instant) {
    const effects = potion.effects;
    if (effects.energyRestore) {
      player.energy = Math.min(getPlayerMaxEnergy(), player.energy + effects.energyRestore);
    }
    if (effects.muscle) {
      player.muscle += effects.muscle;
    }
    if (effects.fitness) {
      player.fitness += effects.fitness;
    }
    if (effects.xp) {
      applyPlayerGains(0, 0, effects.xp);
    }
    const now = Date.now();
    state.potionCooldowns[potion.id] = now;
    addLog(`${player.name} drank a ${potion.name}.`);
  } else {
    const now = Date.now();
    const expiresAt = now + potion.durationMs;
    state.potionCooldowns[potion.id] = now;
    const existing = player.activeBuffs.find((buff) => buff.potionId === potion.id);
    if (existing) {
      existing.expiresAt = expiresAt;
      existing.lastUsed = now;
    } else {
      player.activeBuffs.push({
        potionId: potion.id,
        name: potion.name,
        expiresAt,
        lastUsed: now,
        effects: { ...potion.effects }
      });
    }
    if (potion.effects.energyCapBonus) {
      player.energy = Math.min(getPlayerMaxEnergy(), player.energy + potion.effects.energyCapBonus);
    }
    addLog(`${player.name} used ${potion.name} for 5 minutes.`);
  }

  serverRecordPotionUse(potion.id, "player", cooldownMs);
  saveGame();
  render();
}

function buyPlayerCashItem(item) {
  const player = state.player;
  if (!item || player.cash < item.cashCost) {
    addLog(item ? `Not enough cash for ${item.name}.` : "Invalid purchase.");
    return;
  }

  player.cash -= item.cashCost;
  const effects = item.effects || {};
  if (effects.energyRestore) {
    player.energy = Math.min(getPlayerMaxEnergy(), player.energy + effects.energyRestore);
  }
  if (effects.muscle) {
    player.muscle += effects.muscle;
  }
  if (effects.fitness) {
    player.fitness += effects.fitness;
  }
  if (effects.xp) {
    applyPlayerGains(0, 0, effects.xp);
  }

  addLog(`${player.name} bought ${item.name} for <span class="loss">${money(item.cashCost)}</span>.`);
  saveGame();
  render();
}

let secondsSinceSave = 0;
let dayInProgress = false;
let newDayCooldownUntil = 0;
let newDayCountdownTimer = null;

const NEW_DAY_COOLDOWN_MS = 3000;

function updateNewDayButton() {
  if (!els.newDay) return;
  if (state.gameMode === "player") {
    els.newDay.disabled = false;
    els.newDay.textContent = "Rest Day";
    return;
  }
  const remaining = newDayCooldownUntil - Date.now();
  if (remaining > 0) {
    els.newDay.disabled = true;
    const sec = Math.ceil(remaining / 1000);
    els.newDay.textContent = `Wait ${sec}s...`;
  } else if (dayInProgress) {
    els.newDay.disabled = true;
    els.newDay.textContent = "Processing...";
  } else {
    els.newDay.disabled = false;
    els.newDay.textContent = "Open Next Day";
  }
}

function startNewDayCountdown() {
  newDayCooldownUntil = Date.now() + NEW_DAY_COOLDOWN_MS;
  if (newDayCountdownTimer) clearInterval(newDayCountdownTimer);
  updateNewDayButton();
  newDayCountdownTimer = setInterval(() => {
    if (Date.now() >= newDayCooldownUntil) {
      clearInterval(newDayCountdownTimer);
      newDayCountdownTimer = null;
    }
    updateNewDayButton();
  }, 250);
}
let selectedAuth = "signup";
const repGemMilestones = [
  { rep: 25, gems: 1 },
  { rep: 50, gems: 2 },
  { rep: 75, gems: 3 },
  { rep: 100, gems: 5 },
  { rep: 150, gems: 7 },
  { rep: 225, gems: 10 }
];

function money(value) {
  return `$${Math.round(value).toLocaleString()}`;
}

function todayKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function addGems(amount, reason) {
  state.gems += amount;
  addLog(`Earned <span class="gem-text">${amount} gems</span> from ${reason}.`);
}

function getPlayerName() {
  return state.gameMode === "player" ? state.player.name : state.gymName || "Iron District";
}

let savePending = false;
let saveRetryCount = 0;
const MAX_SAVE_RETRIES = 3;

async function saveGame() {
  const user = auth.currentUser;
  if (!user) return;

  const userId = user.uid;

  if (state.user && state.user.uid && state.user.uid !== userId) {
    console.error("[Save] UID mismatch — refusing to save. auth.uid:", userId, "state.uid:", state.user.uid);
    return;
  }

  const cleanState = JSON.parse(JSON.stringify(state));
  delete cleanState.user;

  const save = {
    uid: userId,
    state: cleanState,
    upgrades: upgrades.map((upgrade) => ({ id: upgrade.id, level: upgrade.level || 0 })),
    staff: staff.map((staffMember) => ({ id: staffMember.id, level: staffMember.level || 0 })),
    rivals: rivals,
    lastSavedAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  try {
    await db.collection("users").doc(userId).set(save);
    saveRetryCount = 0;
  } catch (error) {
    console.error("[Save] Error saving game:", error);
    if (saveRetryCount < MAX_SAVE_RETRIES) {
      saveRetryCount++;
      savePending = true;
      setTimeout(() => { savePending = false; saveGame(); }, 5000);
    }
  }
}

function resetGlobalArrays() {
  for (const item of upgrades) { item.level = 0; }
  for (const item of staff) { item.level = 0; }
  for (let i = 0; i < rivals.length; i++) {
    Object.assign(rivals[i], RIVAL_DEFAULTS[i] || {});
  }
}

async function loadGame() {
  const user = auth.currentUser;
  if (!user) return false;

  try {
    const doc = await db.collection("users").doc(user.uid).get();
    if (doc.exists) {
      const save = doc.data();

      if (save.uid && save.uid !== user.uid) {
        console.error("[Load] UID mismatch in Firestore doc — refusing to load. doc.uid:", save.uid, "auth.uid:", user.uid);
        return false;
      }

      resetGlobalArrays();

      const savedState = save.state || {};
      const merged = {};
      for (const key of Object.keys(startingState)) {
        if (key in savedState && savedState[key] !== undefined && savedState[key] !== null) {
          merged[key] = JSON.parse(JSON.stringify(savedState[key]));
        } else {
          merged[key] = JSON.parse(JSON.stringify(startingState[key]));
        }
      }
      Object.assign(state, merged);

      state.rebirths = savedState.rebirths !== undefined ? savedState.rebirths : 0;
      state.tutorialComplete = savedState.tutorialComplete !== undefined ? savedState.tutorialComplete : false;
      state.tutorialProgress = savedState.tutorialProgress || defaultTutorialProgress();
      state.ownerActiveBuffs = Array.isArray(savedState.ownerActiveBuffs) ? savedState.ownerActiveBuffs : [];
      state.potionCooldowns = savedState.potionCooldowns || {};
      state.ownerPotionCooldowns = savedState.ownerPotionCooldowns || {};
      state.currentFloor = savedState.currentFloor || 1;
      state.playerCurrentFloor = savedState.playerCurrentFloor || 1;
      state.log = Array.isArray(savedState.log) ? savedState.log : state.log;

      state.user = { uid: user.uid, email: user.email };

      normalizeState();
      syncServerCooldowns();

      for (const savedItem of save.upgrades || []) {
        const item = upgrades.find((upgrade) => upgrade.id === savedItem.id);
        if (item) item.level = savedItem.level || 0;
      }

      for (const savedItem of save.staff || []) {
        const item = staff.find((staffMember) => staffMember.id === savedItem.id);
        if (item) item.level = savedItem.level || 0;
      }

      if (Array.isArray(save.rivals)) {
        save.rivals.forEach((savedRival, index) => {
          if (rivals[index]) Object.assign(rivals[index], savedRival);
        });
      }

      console.log("[Load] Game loaded for UID:", user.uid);
      return true;
    }
    return false;
  } catch (error) {
    console.error("[Load] Error loading game:", error);
    return false;
  }
}

function normalizeState() {
  if (!Number.isFinite(state.recoveryCooldown)) {
    state.recoveryCooldown = 0;
  }
  if (!Number.isFinite(state.gems)) {
    state.gems = 0;
  }
  if (!Number.isFinite(state.playedSeconds)) {
    state.playedSeconds = 0;
  }
  if (!state.lastDailyGemDate) {
    state.lastDailyGemDate = "";
  }
  if (!Array.isArray(state.claimedRepGemMilestones)) {
    state.claimedRepGemMilestones = [];
  }
  if (!Array.isArray(state.ownedGyms)) {
    state.ownedGyms = [];
  }
  if (!state.customerRequests || typeof state.customerRequests !== "object") {
    state.customerRequests = { ...startingState.customerRequests };
  }
  if (!Number.isFinite(state.customerRequests.nextOfferDay)) {
    state.customerRequests.nextOfferDay = Math.max(2, state.day + 1);
  }
  if (state.customerRequests.active) {
    const active = state.customerRequests.active;
    const upgrade = upgrades.find((item) => item.id === active.upgradeId);
    if (!upgrade || !Number.isFinite(active.targetLevel) || active.targetLevel <= 0 || !isUnlocked(upgrade)) {
      state.customerRequests.active = null;
    }
  }
  if (!state.social || typeof state.social !== "object") {
    state.social = JSON.parse(JSON.stringify(startingState.social));
  }
  if (!Array.isArray(state.social.feed)) {
    state.social.feed = [];
  }
  if (!Number.isFinite(state.social.nextPostId) || state.social.nextPostId < 1) {
    state.social.nextPostId = 1;
  }
  if (!Number.isFinite(state.social.lastSeenPostId) || state.social.lastSeenPostId < 0) {
    state.social.lastSeenPostId = 0;
  }
  if (!state.social.uiView || (state.social.uiView !== "feed" && state.social.uiView !== "notifications")) {
    state.social.uiView = "feed";
  }
  if (!Number.isFinite(state.social.lastTickDay) || state.social.lastTickDay < 1) {
    state.social.lastTickDay = state.day;
  }
  if (!state.social.owner || typeof state.social.owner !== "object") {
    state.social.owner = JSON.parse(JSON.stringify(startingState.social.owner));
  }
  if (!state.social.player || typeof state.social.player !== "object") {
    state.social.player = JSON.parse(JSON.stringify(startingState.social.player));
  }
  if (!Number.isFinite(state.social.owner.followers)) state.social.owner.followers = 0;
  if (!Number.isFinite(state.social.player.followers)) state.social.player.followers = 0;
  if (!Array.isArray(state.social.owner.claimedMilestones)) state.social.owner.claimedMilestones = [];
  if (!Array.isArray(state.social.player.claimedMilestones)) state.social.player.claimedMilestones = [];
  if (!Number.isFinite(state.social.owner.lastInfluencerDay)) state.social.owner.lastInfluencerDay = -999;
  if (!Number.isFinite(state.social.owner.lastViralDay)) state.social.owner.lastViralDay = -999;
  if (!Number.isFinite(state.social.owner.lastPostDay)) state.social.owner.lastPostDay = -999;
  if (!Number.isFinite(state.social.owner.postsThisDay)) state.social.owner.postsThisDay = 0;
  if (!Number.isFinite(state.social.owner.lastDayDelta)) state.social.owner.lastDayDelta = 0;
  if (!Number.isFinite(state.social.player.lastDayDelta)) state.social.player.lastDayDelta = 0;
  if (!Array.isArray(state.ownerActiveBuffs)) {
    state.ownerActiveBuffs = [];
  }
  if (!state.potionCooldowns) {
    state.potionCooldowns = {};
  }
  if (!state.ownerPotionCooldowns) {
    state.ownerPotionCooldowns = {};
  }
  normalizeTutorialProgress();
  if (!Number.isFinite(state.currentFloor) || state.currentFloor < 1 || state.currentFloor > OWNER_MAX_FLOOR) {
    state.currentFloor = 1;
  }
  if (!Number.isFinite(state.playerCurrentFloor) || state.playerCurrentFloor < 1 || state.playerCurrentFloor > PLAYER_MAX_FLOOR) {
    state.playerCurrentFloor = 1;
  }
  if (!state.gameMode) {
    state.gameMode = "owner";
  }
  if (!state.player) {
    state.player = { ...startingState.player };
  }
  state.player = { ...startingState.player, ...state.player };
  if (!state.player.dietMode) {
    state.player.dietMode = "maintain";
  }
  if (!Number.isFinite(state.player.calories)) {
    state.player.calories = 2000;
  }
  if (!Number.isFinite(state.player.maxCalories)) {
    state.player.maxCalories = 3000;
  }
  if (!Number.isFinite(state.player.weight)) {
    state.player.weight = 150;
  }
  if (!Number.isFinite(state.player.bodyFat)) {
    state.player.bodyFat = 20;
  }
  if (state.player.activeMachine && !getWorkoutMachine(state.player.activeMachine)) {
    state.player.activeMachine = null;
  }
  if (state.player.energy <= 0 && state.player.activeMachine) {
    state.player.activeMachine = null;
  }
  if (!Array.isArray(state.player.activeBuffs)) {
    state.player.activeBuffs = [];
  }
  pruneExpiredBuffs();
  pruneExpiredOwnerBuffs();
  normalizePlayerProfile();
  state.player.energy = Math.min(state.player.energy, getPlayerMaxEnergy());
  if (!state.gymName) {
    state.gymName = "Iron District";
  }
  if (!Array.isArray(state.log)) {
    state.log = [];
  }
  if (state.rebirths === 0 && state.day <= 3) {
    state.cash = Math.max(state.cash, startingState.cash);
    state.members = Math.max(state.members, startingState.members);
    state.reputation = Math.max(state.reputation, startingState.reputation);
  }
}

function ownsChainGym(gym) {
  return state.ownedGyms.includes(gym.id);
}

function chainUnlocked() {
  return state.rebirths >= 10;
}

function chainGymAvailable(gym) {
  if (!chainUnlocked()) return false;
  if (gym.minRebirth != null && state.rebirths < gym.minRebirth) return false;
  return true;
}

function closeChainGymModal() {
  els.chainGymModal?.classList.add("hidden");
}

function openChainGymModal(gym) {
  if (!els.chainGymModal || !els.chainGymModalContent || !gym) return;
  const owned = ownsChainGym(gym);
  const unlocked = chainUnlocked();
  const available = chainGymAvailable(gym);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/"/g, "&quot;");
  const highlightsHtml = (gym.highlights || []).map((line) => `<li>${esc(line)}</li>`).join("");

  let footText = "";
  let footExtraClass = "";
  if (owned) {
    footExtraClass = " owned-foot";
    footText =
      "This site is on your chain. It pays into daily income, members, and reputation while you run your flagship.";
  } else if (!unlocked) {
    footText = "Chain investing unlocks after Rebirth 10. Rebirths preserve gems and owned chain gyms.";
  } else if (!available && gym.minRebirth != null) {
    footText = `Your brand tier is not high enough yet. This listing requires Rebirth ${gym.minRebirth}+ (you are at ${state.rebirths}).`;
  } else {
    footText =
      "Buying adds the listed members and reputation immediately and folds daily chain income into Open Next Day.";
  }

  els.chainGymModalContent.innerHTML = `
    <div class="chain-gym-modal-head">
      <div class="chain-gym-modal-icon" aria-hidden="true">${esc(gym.icon)}</div>
      <div>
        <h2>${esc(gym.name)}</h2>
        <p class="chain-gym-tagline">${esc(gym.tagline || gym.description)}</p>
      </div>
    </div>
    <div class="chain-gym-stats">
      <div><span>Daily income</span><strong>${money(gym.income)}</strong></div>
      <div><span>Members</span><strong>+${gym.members}</strong></div>
      <div><span>Rep / day</span><strong>+${gym.rep}</strong></div>
    </div>
    <dl class="chain-gym-facts">
      <div><dt>Neighborhood</dt><dd>${esc(gym.neighborhood || "—")}</dd></div>
      <div><dt>Footprint</dt><dd>${esc(gym.footprint || "—")}</dd></div>
      <div><dt>Member mix</dt><dd>${esc(gym.memberMix || "—")}</dd></div>
    </dl>
    <div class="chain-gym-highlights">
      <h3>Site notes</h3>
      <ul>${highlightsHtml}</ul>
    </div>
    <p class="chain-gym-modal-foot${footExtraClass}">${footText}</p>
  `;

  els.chainGymModal.classList.remove("hidden");
}

function chainTotals() {
  return chainGyms.reduce((totals, gym) => {
    if (!ownsChainGym(gym)) return totals;
    totals.income += gym.income;
    totals.members += gym.members;
    totals.rep += gym.rep;
    totals.count += 1;
    return totals;
  }, { income: 0, members: 0, rep: 0, count: 0 });
}

function buyChainGym(gym) {
  if (!chainGymAvailable(gym) || ownsChainGym(gym)) return;
  if (state.cash < gym.cashCost || state.gems < gym.gemCost) return;

  state.cash -= gym.cashCost;
  state.gems -= gym.gemCost;
  state.ownedGyms.push(gym.id);
  state.members += gym.members;
  state.reputation += gym.rep;
  addLog(`Bought ${gym.name} for <span class="loss">${money(gym.cashCost)}</span> and <span class="gem-text">${gym.gemCost} gems</span>. Your chain now earns ${money(gym.income)} more per day.`);
  checkReputationGemRewards();
  saveGame();
  render();
}

function claimDailyGems() {
  if (state.lastDailyGemDate === todayKey()) return;
  state.lastDailyGemDate = todayKey();
  addGems(3, "the daily reward");
  saveGame();
  render();
}

function checkReputationGemRewards() {
  for (const milestone of repGemMilestones) {
    const key = `${state.rebirths}:${milestone.rep}`;
    if (state.reputation >= milestone.rep && !state.claimedRepGemMilestones.includes(key)) {
      state.claimedRepGemMilestones.push(key);
      addGems(milestone.gems, `${milestone.rep} reputation`);
    }
  }
}

function tickPlayTime() {
  if (!state.user || !state.tutorialComplete || document.body.classList.contains("onboarding-active") || document.body.classList.contains("tutorial-active")) return;
  state.playedSeconds += 1;
  secondsSinceSave += 1;

  if (state.playedSeconds >= 3600) {
    const earned = Math.floor(state.playedSeconds / 3600);
    state.playedSeconds %= 3600;
    addGems(earned, "playing for an hour");
    saveGame();
    render();
    return;
  }

  if (secondsSinceSave >= 60) {
    secondsSinceSave = 0;
    saveGame();
  }

  if (state.gameMode === "player") {
    if (pruneExpiredBuffs()) {
      saveGame();
      render();
      return;
    }
    if (state.player.activeBuffs.length) {
      renderPlayerBuffs();
    }
  } else {
    if (pruneExpiredOwnerBuffs()) {
      saveGame();
      render();
      return;
    }
    if (state.ownerActiveBuffs.length) {
      renderOwnerShop();
    }
  }

  renderGems();
}

function rebirthRequirement() {
  if (state.rebirths < 5) {
    return 100 + state.rebirths * 55;
  }
  const base = 100 + 4 * 55; // 320 for rebirth 4
  const extraRebirths = state.rebirths - 4;
  const linear = base + extraRebirths * 100; // 100 rep per rebirth after 5
  if (state.rebirths < 15) return linear;

  const pivotRebirth = 14;
  const pivotRequirement = base + (pivotRebirth - 4) * 100; // 1320
  const lateSteps = state.rebirths - pivotRebirth;
  const lateExtra = lateSteps * 130 + Math.round(100 * (lateSteps * (lateSteps + 1)) / 2);
  if (state.rebirths < 20) return pivotRequirement + lateExtra;

  const r20Requirement = pivotRequirement + 6 * 130 + Math.round(100 * (6 * 7) / 2); // 1320 + 780 + 2100 = 4200
  const veryLateSteps = state.rebirths - 19;
  const veryLateExtra = veryLateSteps * 175 + Math.round(140 * (veryLateSteps * (veryLateSteps + 1)) / 2);
  return r20Requirement + veryLateExtra;
}

function rebirthMultiplier() {
  const rebirths = Math.max(0, state.rebirths || 0);
  const base = 1 + rebirths * 0.18;
  if (rebirths < 14) return base;
  return base + (rebirths - 13) * 0.02;
}

function cost(item) {
  return Math.round(item.baseCost * Math.pow(1.9, item.level) * (1 + state.rebirths * 0.08));
}

function isUnlocked(item) {
  return state.rebirths >= (item.minRebirth || 0);
}

const customerRequestTemplates = {
  cardio: ["Customers want better treadmills", "People want a bigger cardio area", "Members are asking for newer cardio gear"],
  weights: ["Members are asking for higher level benches", "Lifters want heavier plates and better racks", "Customers want upgraded free weights"],
  studio: ["Members want more class space", "Customers are asking for better group classes", "People want a bigger studio schedule"],
  locker: ["Customers want cleaner locker rooms", "Members are asking for nicer showers", "People want better changing rooms"],
  juice: ["Members want a better juice bar", "Customers are asking for more smoothie options", "People want a bigger snack counter"],
  recovery: ["Members want a bigger recovery lounge", "Customers are asking for better stretching space", "People want more recovery equipment"],
  boxing: ["Members want better boxing gear", "Customers are asking for higher level heavy bags", "People want a bigger boxing corner"],
  default: ["Customers want better equipment", "Members are asking for upgrades", "People want the gym leveled up"]
};

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randInt(min, max) {
  if (max <= min) return min;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function customerRequestActive() {
  return state.customerRequests?.active || null;
}

function unlockedUpgradeRequestPool() {
  return upgrades.filter((upgrade) => isUnlocked(upgrade));
}

function medianUpgradeLevel(list) {
  if (!Array.isArray(list) || list.length === 0) return 0;
  const levels = list.map((item) => item.level || 0).sort((a, b) => a - b);
  return levels[Math.floor(levels.length / 2)] || 0;
}

function pickCustomerRequestUpgrade() {
  const pool = unlockedUpgradeRequestPool();
  if (!pool.length) return null;
  const median = medianUpgradeLevel(pool);
  const candidates = pool.filter((item) => (item.level || 0) <= median + 1);
  return pickRandom(candidates.length ? candidates : pool);
}

function customerRequestTier(upgrade, targetLevel) {
  const currentLevel = upgrade.level || 0;
  const delta = Math.max(1, targetLevel - currentLevel);
  const score = delta + Math.floor(targetLevel / 3) + Math.floor(state.rebirths / 4) + (upgrade.minRebirth ? 1 : 0);
  return clampNumber(Math.floor(score / 2) + 1, 1, 5);
}

function customerRequestReward(tier) {
  const rep = Math.round((6 + tier * 5) * (1 + state.rebirths * 0.12));
  const rebirthBonus = Math.floor(Math.sqrt(Math.max(0, state.rebirths || 0)) / 4);
  const gems = clampNumber(1 + Math.floor((tier - 1) * 0.7) + rebirthBonus, 1, 6);
  const hasBuff = tier >= 3 && Math.random() < 0.15 + (tier - 3) * 0.12;
  if (!hasBuff) return { rep, gems, buff: null };
  const incomeMultiplier = 1 + Math.min(0.12, 0.04 + tier * 0.015);
  const memberMultiplier = 1 + Math.min(0.10, 0.03 + tier * 0.012);
  const repMultiplier = 1 + Math.min(0.08, 0.02 + tier * 0.01);
  const durationMs = 60 * 1000;
  return {
    rep,
    gems,
    buff: {
      name: `Customer Buzz (Tier ${tier})`,
      durationMs,
      effects: { incomeMultiplier, memberMultiplier, repMultiplier }
    }
  };
}

function customerRequestCopy(upgrade, targetLevel) {
  const templates = customerRequestTemplates[upgrade.id] || customerRequestTemplates.default;
  const prefix = pickRandom(templates) || "Customers want better equipment";
  return `${prefix}. Upgrade ${upgrade.name} to level ${targetLevel}.`;
}

function offerCustomerRequest() {
  if (!state.customerRequests) state.customerRequests = { ...startingState.customerRequests };
  if (customerRequestActive()) return false;
  if (state.day < state.customerRequests.nextOfferDay) return false;
  const pool = unlockedUpgradeRequestPool();
  if (!pool.length) return false;
  const chance = clampNumber(0.25 + state.rebirths * 0.01, 0.25, 0.42);
  if (Math.random() > chance) {
    state.customerRequests.nextOfferDay = state.day + 1;
    return false;
  }

  const upgrade = pickCustomerRequestUpgrade();
  if (!upgrade) return false;
  const median = medianUpgradeLevel(pool);
  const earlyLock = state.rebirths === 0 && state.day <= 4;
  const deltaCap = earlyLock ? 1 : clampNumber(1 + Math.floor(state.rebirths / 4) + Math.floor(median / 3), 1, 4);
  const targetLevel = Math.max(1, (upgrade.level || 0) + randInt(1, deltaCap));
  const tier = customerRequestTier(upgrade, targetLevel);
  const expiresDay = state.day + 4 + Math.floor((tier - 1) / 2);
  const reward = customerRequestReward(tier);
  const feedback = customerRequestCopy(upgrade, targetLevel);

  state.customerRequests.active = {
    upgradeId: upgrade.id,
    targetLevel,
    tier,
    createdDay: state.day,
    expiresDay,
    feedback,
    reward
  };
  addLog(`${feedback} Complete it for bonus rewards.`);
  return true;
}

function formatCustomerRequestReward(reward) {
  if (!reward) return "";
  const incomePct = reward.buff?.effects?.incomeMultiplier ? Math.round((reward.buff.effects.incomeMultiplier - 1) * 100) : 0;
  const repPct = reward.buff?.effects?.repMultiplier ? Math.round((reward.buff.effects.repMultiplier - 1) * 100) : 0;
  const memberPct = reward.buff?.effects?.memberMultiplier ? Math.round((reward.buff.effects.memberMultiplier - 1) * 100) : 0;
  const boosts = [incomePct ? `+${incomePct}% income` : "", memberPct ? `+${memberPct}% members` : "", repPct ? `+${repPct}% rep` : ""].filter(Boolean).join(", ");
  const buffText = boosts ? ` + ${boosts} (1m)` : "";
  return `+${reward.rep} rep, +${reward.gems} gems${buffText}`;
}

function grantCustomerRequestReward(request) {
  if (!request || request.claimed) return;
  const reward = request.reward;
  state.reputation += reward.rep;
  addLog(`Customer request completed. Gained <span class="gain">+${reward.rep} rep</span>.`);
  addGems(reward.gems, "customer feedback");
  if (reward.buff?.effects && (state.ownerActiveBuffs || []).length < MAX_OWNER_ACTIVE_BUFFS) {
    state.ownerActiveBuffs.push({
      name: reward.buff.name,
      expiresAt: Date.now() + reward.buff.durationMs,
      effects: { ...reward.buff.effects }
    });
    addLog(`${reward.buff.name} is active for 1 minute.`);
  }
  request.claimed = true;
  state.customerRequests.active = null;
  state.customerRequests.nextOfferDay = state.day + randInt(2, 4);
}

function checkCustomerRequestCompletion(source) {
  const request = customerRequestActive();
  if (!request) return false;
  const upgrade = upgrades.find((item) => item.id === request.upgradeId);
  if (!upgrade) return false;
  if (state.day > request.expiresDay) return false;
  if ((upgrade.level || 0) < request.targetLevel) return false;
  grantCustomerRequestReward(request);
  return true;
}

function advanceCustomerRequestsForNewDay() {
  const request = customerRequestActive();
  if (request) {
    if (state.day > request.expiresDay) {
      const upgrade = upgrades.find((item) => item.id === request.upgradeId);
      const name = upgrade ? upgrade.name : "that upgrade";
      addLog(`Customer feedback moved on — ${name} request expired.`);
      state.customerRequests.active = null;
      state.customerRequests.nextOfferDay = state.day + 1;
      return true;
    }
    return checkCustomerRequestCompletion("day");
  }
  return offerCustomerRequest();
}

function renderCustomerRequests() {
  if (state.gameMode !== "owner") return;
  const panel = els.customerRequestPanel;
  if (!panel) return;
  const request = customerRequestActive();
  const dot = els.requestNotification || document.getElementById("requestNotification");
  const timerEl = els.customerRequestTimer;
  const textEl = els.customerRequestText;
  const progressEl = els.customerRequestProgress;
  const rewardEl = els.customerRequestReward;

  panel.classList.remove("hidden");

  if (!request) {
    if (dot) dot.classList.remove("visible");
    if (timerEl) timerEl.textContent = `Next update: Day ${Math.max(state.day + 1, state.customerRequests?.nextOfferDay || state.day + 1)}`;
    if (textEl) textEl.textContent = "No active requests right now. Keep upgrading — new feedback appears over time.";
    if (progressEl) progressEl.textContent = "";
    if (rewardEl) rewardEl.textContent = "";
    return;
  }

  if (dot) dot.classList.add("visible");
  const upgrade = upgrades.find((item) => item.id === request.upgradeId);
  const name = upgrade ? upgrade.name : "Upgrade";
  const current = upgrade ? (upgrade.level || 0) : 0;
  const remainingDays = Math.max(0, request.expiresDay - state.day);
  if (timerEl) timerEl.textContent = `Refreshes in ${remainingDays} day${remainingDays === 1 ? "" : "s"}`;
  if (textEl) textEl.textContent = request.feedback || `Upgrade ${name} to level ${request.targetLevel}.`;
  if (progressEl) progressEl.textContent = `${name}: ${current}/${request.targetLevel}`;
  if (rewardEl) rewardEl.textContent = formatCustomerRequestReward(request.reward);
}

const socialNpcAccounts = [
  { name: "ProteinGoblin", handle: "@protein_goblin" },
  { name: "Cardio Hater", handle: "@no.run.zone" },
  { name: "Pump Police", handle: "@pump_police" },
  { name: "Lat Prophet", handle: "@latprophet" },
  { name: "Gym Mom", handle: "@gym.mom.energy" },
  { name: "Creatine Dealer", handle: "@creatine.chemist" },
  { name: "Sleeve Season", handle: "@sleeve.season" },
  { name: "Plate Snatcher", handle: "@plate_snatcher" },
  { name: "Core Complaints", handle: "@core_complaints" }
];

const socialInfluencers = [
  { name: "QuadFather", handle: "@quadfather", tier: 1 },
  { name: "BenchQueen", handle: "@bench.queen", tier: 1 },
  { name: "Deadlift Diary", handle: "@deadlift.diary", tier: 2 },
  { name: "Swole Scholar", handle: "@swole.scholar", tier: 2 },
  { name: "Cardio CEO", handle: "@cardio.ceo", tier: 3 },
  { name: "Hype Trainer", handle: "@hype.trainer", tier: 3 },
  { name: "Viral Viking", handle: "@viral.viking", tier: 4 },
  { name: "Luxury Lifter", handle: "@luxury.lifter", tier: 5 }
];

const socialPlayerMilestones = [
  { followers: 100, gems: 1 },
  { followers: 500, gems: 2 },
  { followers: 1500, gems: 3 },
  { followers: 5000, gems: 5 },
  { followers: 15000, gems: 8 },
  { followers: 50000, gems: 12 }
];

const socialOwnerMilestones = [
  { followers: 500, gems: 1, rep: 5 },
  { followers: 2000, gems: 2, rep: 10 },
  { followers: 8000, gems: 4, rep: 18 },
  { followers: 25000, gems: 6, rep: 28 },
  { followers: 80000, gems: 10, rep: 45 },
  { followers: 250000, gems: 16, rep: 70 }
];

const socialCommentLines = [
  "respectfully this is a certified pump moment",
  "drop the routine before i start doing cardio on purpose",
  "this is why the mirrors fear you",
  "the form police are watching and they approve",
  "average day at the iron temple",
  "this is so motivational i almost cleaned my shaker",
  "we need a 4K replay of that rep",
  "not me opening this app mid-set",
  "okay but who left the plates everywhere"
];

const socialAmbientLines = [
  "New PB day. The gym floor is loud.",
  "Someone just yelled \"LIGHTWEIGHT\" and scared the treadmills.",
  "Reminder: re-racking plates is free, emotionally.",
  "Hydration check. Your water bottle is watching.",
  "Gym etiquette tier list just dropped.",
  "Spotted: a preworkout scoop the size of a small moon."
];

function formatCompactNumber(value) {
  const number = Math.max(0, Math.floor(value || 0));
  if (number < 1000) return String(number);
  if (number < 1000000) return `${(number / 1000).toFixed(number < 10000 ? 1 : 0)}K`.replace(".0K", "K");
  return `${(number / 1000000).toFixed(number < 10000000 ? 1 : 0)}M`.replace(".0M", "M");
}

function cleanHandle(input) {
  const raw = String(input || "").toLowerCase().replace(/[^a-z0-9]+/g, ".");
  return raw.replace(/^\.+|\.+$/g, "") || "gym";
}

function getGymHandle() {
  return `@${cleanHandle(state.gymName || "iron district")}.gym`;
}

function getPlayerHandle() {
  return `@${cleanHandle(state.player?.name || "rookie")}`;
}

function getSocialFollowers(mode) {
  if (!state.social) return 0;
  if (mode === "owner") return Math.max(0, Math.floor(state.social.owner?.followers || 0));
  return Math.max(0, Math.floor(state.social.player?.followers || 0));
}

function getOwnerSocialModifiers() {
  const followers = getSocialFollowers("owner");
  const scale = Math.log10(followers + 10);
  const memberGainMultiplier = 1 + clampNumber(scale * 0.04, 0, 0.22);
  const memberLossMultiplier = 1 - clampNumber(scale * 0.015, 0, 0.12);
  const incomeMultiplier = 1 + clampNumber(scale * 0.015, 0, 0.08);
  return { memberGainMultiplier, memberLossMultiplier, incomeMultiplier };
}

function socialAllAccounts() {
  const gyms = rivals.map((rival) => ({
    name: rival.name,
    handle: `@${cleanHandle(rival.name)}.gym`,
    kind: "rival"
  }));
  return [
    ...socialNpcAccounts.map((a) => ({ ...a, kind: "npc" })),
    ...gyms,
    ...socialInfluencers.map((a) => ({ ...a, kind: "influencer" }))
  ];
}

function socialPickAccount(filterFn) {
  const accounts = socialAllAccounts().filter((acc) => (filterFn ? filterFn(acc) : true));
  return pickRandom(accounts) || pickRandom(socialAllAccounts());
}

function socialAddPost({ authorName, handle, body, kind = "post", comments = [], likes = null } = {}) {
  if (!state.social) return null;
  const post = {
    id: state.social.nextPostId,
    day: state.day,
    at: Date.now(),
    authorName: String(authorName || "Unknown"),
    handle: String(handle || "@unknown"),
    kind,
    body: String(body || ""),
    likes: likes == null ? randInt(0, 120) : likes,
    comments: Array.isArray(comments) ? comments : []
  };
  state.social.nextPostId += 1;
  state.social.feed.unshift(post);
  state.social.feed = state.social.feed.slice(0, 60);
  return post;
}

function socialAddComments(post, count) {
  if (!post) return;
  const amount = clampNumber(count, 0, 4);
  for (let i = 0; i < amount; i += 1) {
    const account = socialPickAccount((a) => a.kind === "npc");
    post.comments.push({
      authorName: account.name,
      handle: account.handle,
      body: pickRandom(socialCommentLines) || "nice"
    });
  }
}

function socialMarkSeen() {
  if (!state.social) return;
  state.social.lastSeenPostId = Math.max(state.social.lastSeenPostId || 0, (state.social.nextPostId || 1) - 1);
}

function socialUnreadCount() {
  if (!state.social) return 0;
  const latest = (state.social.nextPostId || 1) - 1;
  return Math.max(0, latest - (state.social.lastSeenPostId || 0));
}

function followerGainScale(currentFollowers) {
  if (currentFollowers < 100) return 1.0;
  if (currentFollowers < 500) return 0.85;
  if (currentFollowers < 1500) return 0.65;
  if (currentFollowers < 4000) return 0.45;
  if (currentFollowers < 10000) return 0.30;
  if (currentFollowers < 30000) return 0.18;
  if (currentFollowers < 80000) return 0.10;
  if (currentFollowers < 200000) return 0.05;
  return 0.025;
}

function socialGainFollowers(mode, amount, reason) {
  if (!state.social) return 0;
  const rawGain = Math.max(0, Math.floor(amount || 0));
  if (rawGain <= 0) return 0;
  const profile = mode === "owner" ? state.social.owner : state.social.player;
  const currentFollowers = Math.floor(profile.followers || 0);
  const scale = mode === "owner" ? followerGainScale(currentFollowers) : 1.0;
  const gain = Math.max(1, Math.floor(rawGain * scale));
  profile.followers = Math.max(0, currentFollowers + gain);
  if (reason) {
    addLog(`Gained <span class="gain">+${gain}</span> ${mode === "owner" ? "gym" : "player"} followers from ${reason}.`);
  }
  socialCheckMilestones(mode);
  return gain;
}

function socialCheckMilestones(mode) {
  const profile = mode === "owner" ? state.social.owner : state.social.player;
  const milestones = mode === "owner" ? socialOwnerMilestones : socialPlayerMilestones;
  const followers = getSocialFollowers(mode);
  for (const milestone of milestones) {
    const key = String(milestone.followers);
    if (followers < milestone.followers) continue;
    if (profile.claimedMilestones.includes(key)) continue;
    profile.claimedMilestones.push(key);
    if (milestone.rep && mode === "owner") {
      state.reputation += milestone.rep;
      addLog(`Social milestone hit: ${formatCompactNumber(milestone.followers)} followers. Bonus <span class="gain">+${milestone.rep} rep</span>.`);
    } else {
      addLog(`Social milestone hit: ${formatCompactNumber(milestone.followers)} followers.`);
    }
    if (milestone.gems) {
      addGems(milestone.gems, "follower milestone");
    }
  }
}

function socialNextMilestone(mode) {
  const followers = getSocialFollowers(mode);
  const milestones = mode === "owner" ? socialOwnerMilestones : socialPlayerMilestones;
  return milestones.find((m) => followers < m.followers) || null;
}

function socialGymTier() {
  const totalUpgradeLevels = upgrades.reduce((sum, item) => sum + (item.level || 0), 0);
  const score = state.rebirths + totalUpgradeLevels / 10 + state.reputation / 80;
  return clampNumber(Math.floor(score), 0, 6);
}

function socialTickRivals() {
  for (const rival of rivals) {
    if (!Number.isFinite(rival.socialFollowers)) rival.socialFollowers = randInt(300, 1800);
    const gain = Math.max(0, Math.round(8 + rival.growth * 8 + rival.reputation * 0.12 + Math.random() * 30));
    rival.socialFollowers += gain;
  }
}

function socialAmbientPost() {
  const roll = Math.random();
  if (roll < 0.5) {
    const npc = socialPickAccount((a) => a.kind === "npc");
    const body = pickRandom(socialAmbientLines) || "gym day";
    const post = socialAddPost({ authorName: npc.name, handle: npc.handle, body, kind: "ambient", likes: randInt(0, 80) });
    socialAddComments(post, randInt(0, 2));
    return;
  }
  const gym = socialPickAccount((a) => a.kind === "rival");
  const flex = [
    "New plates arrived. The clang is immaculate.",
    "We just upgraded our cardio deck. Try to keep up.",
    "Clean locker rooms. Unmatched aura.",
    "Coaching slots open. Your PR is overdue."
  ];
  const body = pickRandom(flex) || "Gym update.";
  const post = socialAddPost({ authorName: gym.name, handle: gym.handle, body, kind: "gym", likes: randInt(10, 160) });
  socialAddComments(post, randInt(0, 3));
}

function socialMaybeViralMoment() {
  const profile = state.social.owner;
  if (!profile) return false;
  if (state.day - profile.lastViralDay < 5) return false;
  const followers = getSocialFollowers("owner");
  const baseChance = 0.008 + clampNumber(Math.log10(followers + 10) * 0.002, 0, 0.015);
  if (Math.random() > baseChance) return false;
  profile.lastViralDay = state.day;
  const tier = socialGymTier();
  const followerGain = Math.round(30 + tier * 20 + Math.log10(followers + 10) * 12);
  socialGainFollowers("owner", followerGain, "a viral gym clip");
  if ((state.ownerActiveBuffs || []).length < MAX_OWNER_ACTIVE_BUFFS) {
    state.ownerActiveBuffs.push({
      name: "Viral Moment",
      expiresAt: Date.now() + 60 * 1000,
      effects: { memberMultiplier: 1.15, incomeMultiplier: 1.08 }
    });
  }
  const npc = socialPickAccount((a) => a.kind === "npc");
  const body = `This ${state.gymName} clip is everywhere. The gym aura is unreal.`;
  const post = socialAddPost({ authorName: npc.name, handle: npc.handle, body, kind: "viral", likes: randInt(200, 1600) });
  socialAddComments(post, randInt(1, 4));
  addLog(`A viral clip boosted foot traffic for 1 minute.`);
  return true;
}

function socialMaybeInfluencerVisit() {
  const profile = state.social.owner;
  if (!profile) return false;
  if (state.day - profile.lastInfluencerDay < 10) return false;
  const tier = socialGymTier();
  const followers = getSocialFollowers("owner");
  const threshold = 600 + tier * 800;
  if (followers < threshold) return false;
  const chance = 0.005 + clampNumber((followers - threshold) / 200000, 0, 0.025);
  if (Math.random() > chance) return false;
  profile.lastInfluencerDay = state.day;
  const available = socialInfluencers.filter((inf) => inf.tier <= tier + 1);
  const influencer = pickRandom(available) || pickRandom(socialInfluencers);
  const memberBoost = Math.round(12 + tier * 10 + Math.log10(followers + 10) * 10);
  const repBoost = Math.round(6 + tier * 3);
  const followerGain = Math.round(60 + tier * 35);
  state.members += memberBoost;
  state.reputation += repBoost;
  socialGainFollowers("owner", followerGain, "an influencer visit");
  if ((state.ownerActiveBuffs || []).length < MAX_OWNER_ACTIVE_BUFFS) {
    state.ownerActiveBuffs.push({
      name: "Influencer Hype",
      expiresAt: Date.now() + 90 * 1000,
      effects: { memberMultiplier: 1.2, repMultiplier: 1.12 }
    });
  }
  const body = `Pulled up to ${state.gymName}. Equipment is legit. Crowd energy is crazy today.`;
  const post = socialAddPost({ authorName: influencer.name, handle: influencer.handle, body, kind: "influencer", likes: randInt(600, 4200) });
  socialAddComments(post, randInt(2, 4));
  addLog(`An influencer visit brought <span class="gain">+${memberBoost} members</span> and <span class="gain">+${repBoost} rep</span>.`);
  return true;
}

function socialTickForNewDay() {
  if (!state.social) return false;
  if (state.social.lastTickDay === state.day) return false;
  state.social.lastTickDay = state.day;
  if (state.social.owner) state.social.owner.postsThisDay = 0;

  const ownerBefore = getSocialFollowers("owner");
  const playerBefore = getSocialFollowers("player");

  socialTickRivals();

  const ownerGainBase = Math.round((4 + state.members / 12 + state.reputation / 30 + upgrades.reduce((sum, item) => sum + (item.level || 0), 0) * 0.3) * (1 + state.rebirths * 0.04));
  const ownerGain = clampNumber(ownerGainBase + randInt(-2, 5), 0, 99999);
  socialGainFollowers("owner", ownerGain);

  const playerLevel = state.player?.level || 1;
  const playerGain = clampNumber(Math.round(1 + playerLevel * 0.35 + randInt(0, 3)), 0, 9999);
  socialGainFollowers("player", playerGain);

  if (Math.random() < 0.7) socialAmbientPost();
  if (Math.random() < 0.35) socialAmbientPost();

  socialMaybeViralMoment();
  socialMaybeInfluencerVisit();

  state.social.owner.lastDayDelta = getSocialFollowers("owner") - ownerBefore;
  state.social.player.lastDayDelta = getSocialFollowers("player") - playerBefore;

  return true;
}

function renderSocial() {
  if (!els.socialFeed || !els.socialFollowerCount) return;
  if (state.gameMode !== "owner" && state.gameMode !== "player") return;

  const unread = socialUnreadCount();
  if (els.socialNotification) {
    els.socialNotification.classList.toggle("visible", unread > 0);
  }

  const mode = state.gameMode === "player" ? "player" : "owner";
  const accountName = mode === "player" ? (state.player?.name || "Rookie Lifter") : (state.gymName || "Your Gym");
  const accountHandle = mode === "player" ? getPlayerHandle() : getGymHandle();
  if (els.socialAccountName) els.socialAccountName.textContent = accountName;
  if (els.socialAccountHint) els.socialAccountHint.textContent = accountHandle;

  const followers = getSocialFollowers(mode);
  els.socialFollowerCount.textContent = formatCompactNumber(followers);
  if (els.socialFollowerTrend) {
    const delta = mode === "player" ? (state.social.player?.lastDayDelta || 0) : (state.social.owner?.lastDayDelta || 0);
    if (delta === 0) {
      els.socialFollowerTrend.textContent = "No change today";
    } else {
      const sign = delta > 0 ? "+" : "";
      els.socialFollowerTrend.textContent = `${sign}${formatCompactNumber(delta)} today`;
    }
  }

  if (els.socialUnreadBadge) {
    els.socialUnreadBadge.textContent = String(unread);
    els.socialUnreadBadge.classList.toggle("hidden", unread <= 0);
  }

  const view = state.social?.uiView || "feed";
  if (els.socialFeedView) els.socialFeedView.classList.toggle("hidden", view !== "feed");
  if (els.socialNotificationsView) els.socialNotificationsView.classList.toggle("hidden", view !== "notifications");
  if (els.socialSubtabs?.forEach) {
    els.socialSubtabs.forEach((tab) => {
      const isActive = tab.dataset.socialView === view;
      tab.classList.toggle("active", isActive);
    });
  }

  const next = socialNextMilestone(mode);
  if (els.socialFollowerNext) {
    if (!next) {
      els.socialFollowerNext.textContent = "All current follower milestones claimed.";
    } else {
      const remaining = Math.max(0, next.followers - followers);
      const rewardParts = [];
      if (next.rep && mode === "owner") rewardParts.push(`+${next.rep} rep`);
      if (next.gems) rewardParts.push(`+${next.gems} gems`);
      const rewardText = rewardParts.length ? `Reward: ${rewardParts.join(", ")}.` : "";
      els.socialFollowerNext.textContent = `${formatCompactNumber(remaining)} more to ${formatCompactNumber(next.followers)}. ${rewardText}`;
    }
  }

  if (els.socialTrendingList) {
    const entries = [
      { name: state.gymName || "Your Gym", followers: getSocialFollowers("owner"), isPlayer: true },
      ...rivals.map((rival) => ({ name: rival.name, followers: Math.floor(rival.socialFollowers || 0) }))
    ].sort((a, b) => b.followers - a.followers).slice(0, 4);
    els.socialTrendingList.innerHTML = entries.map((entry) => `
      <div class="social-trending-row">
        <strong>${entry.name}${entry.isPlayer ? " (You)" : ""}</strong>
        <span>${formatCompactNumber(entry.followers)}</span>
      </div>
    `).join("");
  }

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/"/g, "&quot;");

  const feed = Array.isArray(state.social.feed) ? state.social.feed : [];
  els.socialFeed.innerHTML = feed.slice(0, 25).map((post) => {
    const commentsHtml = (post.comments || []).slice(0, 3).map((comment) => `
      <div class="social-comment"><strong>${esc(comment.authorName)}</strong> <span>${esc(comment.handle)}</span> — ${esc(comment.body)}</div>
    `).join("");
    const meta = `Day ${post.day} • ${formatCompactNumber(post.likes || 0)} likes`;
    return `
      <article class="social-post">
        <div class="social-post-head">
          <div class="social-post-author">
            <strong>${esc(post.authorName)}</strong>
            <span>${esc(post.handle)}</span>
          </div>
          <div class="social-post-meta">${meta}</div>
        </div>
        <div class="social-post-body">${esc(post.body)}</div>
        <div class="social-post-buttons">
          <button type="button" class="social-post-button" data-social-action="like" data-post-id="${post.id}">Like · ${formatCompactNumber(post.likes || 0)}</button>
          <button type="button" class="social-post-button" data-social-action="toggle-comment" data-post-id="${post.id}">Comment · ${formatCompactNumber(post.comments?.length || 0)}</button>
        </div>
        <div class="social-comment-form hidden" data-post-id="${post.id}">
          <input class="social-comment-input" type="text" maxlength="160" placeholder="Write a comment..." />
          <button type="button" class="social-post-button" data-social-action="submit-comment" data-post-id="${post.id}">Reply</button>
        </div>
        <div class="social-post-actions">
          <span>${post.kind === "influencer" ? "Influencer" : post.kind === "viral" ? "Viral" : post.kind === "gym" ? "Gym" : "Post"}</span>
          <span>${post.comments?.length ? `${post.comments.length} comments` : ""}</span>
        </div>
        ${commentsHtml ? `<div class="social-comments">${commentsHtml}</div>` : ""}
      </article>
    `;
  }).join("");

  if (els.socialNotifications) {
    const unseen = feed.filter((post) => post.id > (state.social.lastSeenPostId || 0)).slice(0, 20);
    if (!unseen.length) {
      els.socialNotifications.innerHTML = `<li class="social-notification-empty">No new notifications.</li>`;
    } else {
      els.socialNotifications.innerHTML = unseen.map((post) => `
        <li>
          <button type="button" class="social-notification-item" data-post-id="${post.id}">
            <strong>${esc(post.authorName)}</strong> <span>${esc(post.handle)}</span> — ${esc(post.body)}
          </button>
        </li>
      `).join("");
    }
  }
}

function setupSocialUI() {
  if (els.socialPostButton && els.socialPostInput) {
    els.socialPostButton.addEventListener("click", () => {
      const ok = socialSubmitPost(els.socialPostInput.value);
      if (!ok) return;
      els.socialPostInput.value = "";
      saveGame();
      render();
    });
    els.socialPostInput.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        els.socialPostButton.click();
      }
    });
  }

  if (els.socialQuickPostButton && els.socialPostInput) {
    els.socialQuickPostButton.addEventListener("click", () => {
      const body = state.gameMode === "player" ? socialQuickPostPlayer() : socialQuickPostOwner();
      const ok = socialSubmitPost(body);
      if (!ok) return;
      els.socialPostInput.value = "";
      saveGame();
      render();
    });
  }

  if (els.socialSubtabs?.forEach) {
    els.socialSubtabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const view = tab.dataset.socialView === "notifications" ? "notifications" : "feed";
        state.social.uiView = view;
        renderSocial();
      });
    });
  }

  if (els.socialClearNotifications) {
    els.socialClearNotifications.addEventListener("click", () => {
      socialMarkSeen();
      saveGame();
      renderSocial();
    });
  }

  if (els.socialFeed) {
    els.socialFeed.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-social-action]");
      if (!button) return;
      const postId = Number(button.dataset.postId);
      if (!Number.isFinite(postId)) return;
      const post = state.social?.feed?.find((p) => p.id === postId);
      if (!post) return;
      const action = button.dataset.socialAction;
      if (action === "like") {
        post.likes = Math.max(0, Math.floor(post.likes || 0)) + 1;
        saveGame();
        renderSocial();
        return;
      }
      if (action === "toggle-comment") {
        const form = els.socialFeed.querySelector(`.social-comment-form[data-post-id="${postId}"]`);
        if (!form) return;
        form.classList.toggle("hidden");
        const input = form.querySelector("input");
        if (input && !form.classList.contains("hidden")) input.focus();
        return;
      }
      if (action === "submit-comment") {
        const form = els.socialFeed.querySelector(`.social-comment-form[data-post-id="${postId}"]`);
        const input = form?.querySelector("input");
        const body = String(input?.value || "").trim();
        if (!body) return;
        const playerMode = state.gameMode === "player";
        post.comments = Array.isArray(post.comments) ? post.comments : [];
        post.comments.push({
          authorName: playerMode ? (state.player?.name || "Rookie Lifter") : (state.gymName || "Your Gym"),
          handle: playerMode ? getPlayerHandle() : getGymHandle(),
          body
        });
        if (input) input.value = "";
        if (form) form.classList.add("hidden");
        saveGame();
        renderSocial();
      }
    });
  }

  if (els.socialNotifications) {
    els.socialNotifications.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-post-id]");
      if (!button) return;
      const postId = Number(button.dataset.postId);
      if (!Number.isFinite(postId)) return;
      state.social.lastSeenPostId = Math.max(state.social.lastSeenPostId || 0, postId);
      saveGame();
      renderSocial();
    });
  }
}

const OWNER_MAX_POSTS_PER_DAY = 2;

function socialSubmitPost(body) {
  const text = String(body || "").trim();
  if (!text) return false;
  const playerMode = state.gameMode === "player";
  if (!playerMode && state.social.owner) {
    if (state.social.owner.postsThisDay >= OWNER_MAX_POSTS_PER_DAY) {
      addLog(`Daily post limit reached (${OWNER_MAX_POSTS_PER_DAY}/day). Wait for a new day.`);
      return false;
    }
  }
  const authorName = playerMode ? (state.player?.name || "Rookie Lifter") : (state.gymName || "Your Gym");
  const handle = playerMode ? getPlayerHandle() : getGymHandle();
  const kind = playerMode ? "post" : "gym";
  const likes = playerMode ? randInt(0, 220) : randInt(10, 420);
  const post = socialAddPost({ authorName, handle, body: text, kind, likes });
  socialAddComments(post, playerMode ? randInt(0, 3) : randInt(1, 4));

  const baseGain = playerMode
    ? Math.round(1 + text.length / 26 + randInt(0, 6) + (state.player?.level || 1) * 0.1)
    : Math.round(2 + text.length / 30 + randInt(0, 6) + socialGymTier());
  socialGainFollowers(playerMode ? "player" : "owner", clampNumber(baseGain, 0, playerMode ? 35 : 45));

  if (!playerMode && Math.random() < 0.02 + socialGymTier() * 0.005) {
    socialMaybeViralMoment();
  }

  if (!playerMode && state.social.owner) {
    state.social.owner.lastPostDay = state.day;
    state.social.owner.postsThisDay = (state.social.owner.postsThisDay || 0) + 1;
  }

  return true;
}

function socialQuickPostPlayer() {
  const last = state.social?.player?.lastWorkout;
  const level = state.player?.level || 1;
  if (last && last.machine) {
    const prTag = last.newPr ? ` New PR: ${last.prLabel}.` : "";
    return `Just hit ${last.machine}. Level ${level} grind.${prTag}`;
  }
  return `Gym day complete. Level ${level} and still standing.`;
}

function socialQuickPostOwner() {
  const unlocked = upgrades.filter((item) => isUnlocked(item));
  const featured = pickRandom(unlocked) || upgrades[0];
  const name = featured?.name || "the gym";
  const level = featured?.level || 0;
  const line = level > 0
    ? `Fresh upgrade: ${name} level ${level}.`
    : `Planning upgrades for ${name}.`;
  return `${line} Pull up to ${state.gymName}.`;
}

function canUseRecovery() {
  return state.cash < 0 && state.recoveryCooldown <= 0;
}

function ownerUpgradeRepScale(item) {
  const unlock = Math.max(0, item?.minRebirth || 0);
  if (unlock < 5) return 1;
  if (unlock < 10) return 0.9 - (unlock - 5) * 0.0375;
  if (unlock < 20) return 0.7 - (unlock - 10) * (0.15 / 10);
  const capped = Math.min(35, unlock);
  return 0.55 - (capped - 20) * (0.1 / 15);
}

function ownerUpgradeRepGain(item) {
  const scaled = (item.rep || 0) * rebirthMultiplier() * ownerUpgradeRepScale(item);
  return Math.max(1, Math.round(scaled));
}

function buy(item) {
  if (!isUnlocked(item)) return;
  const price = cost(item);
  if (state.cash < price) return;
  state.cash -= price;
  item.level += 1;
  const repGain = upgrades.includes(item) ? ownerUpgradeRepGain(item) : Math.round(item.rep * rebirthMultiplier());
  state.reputation += repGain;
  state.members += Math.max(1, Math.floor(item.rep / 3));
  addLog(`Bought ${item.name} level ${item.level} for <span class="loss">${money(price)}</span>.`);
  socialGainFollowers("owner", clampNumber(Math.round(1 + item.rep + item.level * 0.2 + randInt(0, 2)), 0, 80));
  if (Math.random() < 0.22) {
    const post = socialAddPost({
      authorName: state.gymName,
      handle: getGymHandle(),
      body: `Upgrade installed: ${item.name} level ${item.level}. Come try it.`,
      kind: "gym",
      likes: randInt(20, 240)
    });
    socialAddComments(post, randInt(0, 3));
  }
  checkReputationGemRewards();
  checkCustomerRequestCompletion("buy");
  saveGame();
  render();
}

function emergencyRecovery() {
  if (!canUseRecovery()) return;

  const rescueCash = 520 + state.rebirths * 120;
  const rescueMembers = 6 + state.rebirths;
  state.cash += rescueCash;
  state.members += rescueMembers;
  state.reputation = Math.max(0, state.reputation - 4);
  state.price = Math.min(state.price, 35);
  state.recoveryCooldown = 5;
  addLog(`Ran an emergency promo and short-term loan. Gained <span class="gain">${money(rescueCash)}</span> and ${rescueMembers} members, but reputation dropped by <span class="loss">4</span>.`);
  saveGame();
  render();
}

function addLog(message) {
  state.log.unshift(`Day ${state.day}: ${message}`);
  state.log = state.log.slice(0, 10);
}

function rankScore(entry) {
  return entry.reputation * 100 + entry.members;
}

function areaRank() {
  const entries = [{ name: getPlayerName(), reputation: state.reputation, members: state.members }, ...rivals];
  return entries
    .sort((a, b) => rankScore(b) - rankScore(a))
    .findIndex((entry) => entry.name === getPlayerName()) + 1;
}

function growRivals() {
  for (const rival of rivals) {
    const challengeBonus = Math.max(0, 5 - areaRank());
    rival.reputation += rival.growth + Math.floor(Math.random() * 3) + challengeBonus;
    rival.members += Math.max(1, Math.floor(rival.reputation / 35));
  }
}

function neglectReport() {
  const cleaner = staff.find((item) => item.id === "cleaner");
  const cleanerLevel = cleaner ? cleaner.level : 0;
  const totalUpgradeLevels = upgrades.reduce((sum, item) => sum + item.level, 0);
  const earlyGrace = state.day <= 5 && state.rebirths === 0 ? 1 : 0;
  const oldEquipmentPressure = Math.max(0, Math.ceil(state.members / 10) - totalUpgradeLevels - earlyGrace);
  const dirtPressure = Math.max(0, Math.ceil(state.members / 12) - cleanerLevel * 2 - earlyGrace);
  const highPricePressure = state.price > 55 ? 1 : 0;
  const penalty = Math.min(12, oldEquipmentPressure + dirtPressure + highPricePressure);

  const complaints = [];
  if (dirtPressure > 0) {
    complaints.push("the gym looked dirty");
  }
  if (oldEquipmentPressure > 0) {
    complaints.push("equipment felt worn out");
  }
  if (highPricePressure > 0) {
    complaints.push("members expected more for the price");
  }

  return { penalty, complaints };
}

function openDay() {
  if (dayInProgress) return;
  if (Date.now() < newDayCooldownUntil) return;
  dayInProgress = true;
  updateNewDayButton();
  try {
    _openDayInner();
  } finally {
    dayInProgress = false;
    startNewDayCountdown();
  }
}

function _openDayInner() {
  const ownerMods = getOwnerBuffModifiers();
  const socialMods = getOwnerSocialModifiers();
  const upgradeIncome = upgrades.reduce((sum, item) => sum + item.level * item.income, 0);
  const staffIncome = staff.reduce((sum, item) => sum + item.level * item.income, 0);
  const staffRep = staff.reduce((sum, item) => sum + item.level * item.rep, 0);
  const chain = chainTotals();
  const neglect = neglectReport();
  const highPricePenalty = Math.max(0, state.price - 40);
  const competitionPenalty = state.day <= 5 && state.rebirths === 0 ? 0 : Math.max(0, areaRank() - 3);
  const repGrowth = Math.max(-7, Math.round((state.reputation + staffRep - highPricePenalty * 1.4) / 24) - competitionPenalty - Math.floor(neglect.penalty / 3));
  const randomSwing = Math.floor(Math.random() * 5) - 2;
  let memberChange = Math.max(-3, Math.round((repGrowth + randomSwing) * ownerMods.memberMultiplier));
  memberChange = Math.round(memberChange * (memberChange >= 0 ? socialMods.memberGainMultiplier : socialMods.memberLossMultiplier));
  /** Established gyms (rebirth 4+) hemorrhage members if reputation hits rock bottom. */
  const memberBrandCrisis = state.rebirths > 3 && state.reputation <= 5;
  if (memberBrandCrisis) {
    const rebirthTier = Math.max(0, state.rebirths - 4);
    const exodusPct = 0.12 + Math.min(0.14, rebirthTier * 0.018);
    const exodus = Math.max(5, Math.round(state.members * exodusPct));
    memberChange -= exodus;
  }
  const baseOperatingCosts = 95 + state.members * 5 + staff.reduce((sum, item) => sum + item.level * 70, 0);
  const debtRelief = state.cash < 0 ? Math.min(90, 45 + Math.abs(state.cash) * 0.08) : 0;
  const starterDiscount = state.day <= 7 && state.rebirths === 0 ? 35 : 0;
  const operatingCosts = Math.max(35, Math.round((baseOperatingCosts - debtRelief - starterDiscount) * (1 - ownerMods.costReduction)));
  const incomeBoost = rebirthMultiplier();
  const income = Math.round((state.members * state.price + upgradeIncome + staffIncome + chain.income) * incomeBoost * ownerMods.incomeMultiplier * socialMods.incomeMultiplier - operatingCosts);

  state.cash += income;
  state.members = Math.max(0, state.members + memberChange);
  state.reputation = Math.max(0, state.reputation + Math.round(Math.sign(memberChange) * ownerMods.repMultiplier) + Math.floor(staffRep / 14) + chain.rep - neglect.penalty);
  state.day += 1;
  socialTickForNewDay();
  advanceCustomerRequestsForNewDay();
  state.recoveryCooldown = Math.max(0, state.recoveryCooldown - 1);
  state.lastIncome = income;
  checkReputationGemRewards();
  growRivals();

  const memberText = memberChange >= 0
    ? `<span class="gain">+${memberChange} members</span>`
    : `<span class="loss">${memberChange} members</span>`;
  const incomeText = income >= 0
    ? `<span class="gain">${money(income)}</span>`
    : `<span class="loss">${money(income)}</span>`;

  addLog(`Opened for business and made ${incomeText}. Area rank #${areaRank()}. Members changed by ${memberText}.`);
  if (memberBrandCrisis) {
    addLog(`Reputation is critically low for your tier — members are canceling and word is spreading fast.`);
  }
  if (chain.count > 0) {
    addLog(`Your gym chain added <span class="gain">${money(chain.income)}</span> and ${chain.rep} reputation today.`);
  }
  if (neglect.penalty > 0) {
    addLog(`Customers complained that ${neglect.complaints.join(" and ")}. Reputation dropped by <span class="loss">${neglect.penalty}</span>.`);
  }
  if (debtRelief > 0) {
    addLog(`Debt mode trimmed today's operating costs by <span class="gain">${money(debtRelief)}</span> so you can recover.`);
  }
  saveGame();
  render();
}

function rebirth() {
  const required = rebirthRequirement();
  if (state.reputation < required) return;

  const previousRebirths = state.rebirths;
  const preservedGems = state.gems;
  const preservedPlayedSeconds = state.playedSeconds;
  const preservedDailyDate = state.lastDailyGemDate;
  const preservedRepGemMilestones = state.claimedRepGemMilestones;
  const preservedOwnedGyms = state.ownedGyms;
  const preservedSocial = state.social;
  state.rebirths += 1;
  Object.assign(state, {
    ...startingState,
    cash: 520 + state.rebirths * 140,
    reputation: 20 + state.rebirths * 4,
    members: 10 + state.rebirths,
    recoveryCooldown: 0,
    gems: preservedGems + 5,
    playedSeconds: preservedPlayedSeconds,
    lastDailyGemDate: preservedDailyDate,
    claimedRepGemMilestones: preservedRepGemMilestones,
    ownedGyms: preservedOwnedGyms,
    social: preservedSocial,
    gymName: state.gymName,
    user: state.user,
    gameMode: state.gameMode,
    tutorialComplete: state.tutorialComplete,
    tutorialProgress: state.tutorialProgress,
    rebirths: state.rebirths,
    log: state.log
  });

  for (const item of [...upgrades, ...staff]) {
    item.level = 0;
  }

  const unlockedRooms = upgrades
    .filter((item) => item.minRebirth && item.minRebirth > previousRebirths && item.minRebirth <= state.rebirths)
    .map((item) => item.name);
  const unlockText = unlockedRooms.length ? ` New room unlocked: ${unlockedRooms.join(", ")}.` : "";
  addLog(`Rebirthed the gym and earned <span class="gem-text">5 gems</span>. Permanent income and reputation gains are now +${Math.round((rebirthMultiplier() - 1) * 100)}%.${unlockText}`);
  socialGainFollowers("owner", 50 + state.rebirths * 15, "rebirthing your gym");
  const rebirthPost = socialAddPost({
    authorName: state.gymName,
    handle: getGymHandle(),
    body: "Rebirth complete. New era, cleaner slate, stronger equipment on the way.",
    kind: "gym",
    likes: randInt(80, 480)
  });
  socialAddComments(rebirthPost, randInt(1, 3));
  checkReputationGemRewards();
  saveGame();
  render();
}

function applyPlayerGains(muscle, fitness, xp) {
  const player = state.player;
  player.muscle += Math.round(muscle * (1 + player.level * 0.05));
  player.fitness += Math.round(fitness * (1 + player.level * 0.04));
  player.xp += xp;

  while (player.xp >= player.level * 100) {
    player.xp -= player.level * 100;
    player.level += 1;
    player.energy = getPlayerMaxEnergy();
    addLog(`${player.name} reached level ${player.level}. Energy refilled.`);
    socialGainFollowers("player", randInt(6, 14) + Math.floor(player.level / 3));
  }
}

function dismountPlayer(reason) {
  if (!state.player.activeMachine) return;
  state.player.activeMachine = null;
  if (reason === "exhausted") {
    addLog(`${state.player.name} ran out of energy and hopped off the machine.`);
  }
  saveGame();
  render();
}

function mountMachine(machineId) {
  const machine = getWorkoutMachine(machineId);
  if (!machine) return;

  if (state.player.activeMachine === machineId) {
    return;
  }

  if (machine.minLevel && state.player.level < machine.minLevel) {
    addLog(`Locked: ${machine.name} — ${playerLevelRequirementLabel(machine)} You are level ${state.player.level}.`);
    return;
  }

  if (state.player.energy < getRepEnergyCost(machine)) {
    addLog(`Not enough energy for ${machine.name}. Rest or buy a potion from the Shop.`);
    return;
  }

  const switching = Boolean(state.player.activeMachine);
  state.player.activeMachine = machineId;
  addLog(switching
    ? `${state.player.name} moved to the ${machine.name}.`
    : `${state.player.name} hopped on the ${machine.name}. Click the floor to workout.`);
  saveGame();
  render();
}

function calcRepGains(machine) {
  const mods = getBuffModifiers();
  const player = state.player;
  const weight = getMachineWeight(machine.id);
  const weightMult = getWeightMultiplier(machine, weight);
  const energyCost = Math.max(1, Math.round(getRepEnergyCost(machine) * (0.9 + (weightMult - 1) * 0.35)));

  let muscleMultiplier = 1;
  let fitnessMultiplier = 1;

  if (state.player.dietMode === "bulk") {
    muscleMultiplier = 1.3;
    fitnessMultiplier = 0.8;
  } else if (state.player.dietMode === "cut") {
    muscleMultiplier = 0.8;
    fitnessMultiplier = 1.3;
  }

  return {
    weight,
    weightMult,
    energyCost,
    muscleGain: Math.max(0, Math.round(machine.muscle * weightMult * (1 + player.level * 0.05) * mods.muscleMultiplier * muscleMultiplier) + mods.muscleFlat),
    fitnessGain: Math.max(0, Math.round(machine.fitness * weightMult * (1 + player.level * 0.04) * mods.fitnessMultiplier * fitnessMultiplier) + mods.fitnessFlat),
    xpGain: Math.max(0, Math.round(machine.xp * weightMult * mods.xpMultiplier))
  };
}

function applyRepGains(gains, machine) {
  const player = state.player;
  player.muscle += gains.muscleGain;
  player.fitness += gains.fitnessGain;
  player.xp += gains.xpGain;
  
  // Adjust weight and body fat based on diet mode and workout
  if (state.player.dietMode === "bulk") {
    // Bulk: gain weight, some muscle, some fat
    player.weight += 0.1;
    player.bodyFat = Math.min(40, player.bodyFat + 0.05);
  } else if (state.player.dietMode === "cut") {
    // Cut: lose weight, lose fat, preserve muscle
    player.weight = Math.max(100, player.weight - 0.05);
    player.bodyFat = Math.max(5, player.bodyFat - 0.1);
  } else {
    // Maintain: balanced
    player.weight += 0.02;
    player.bodyFat += 0.01;
  }
  
  if (machine) {
    applyBodyStatGains(machine, gains.muscleGain, gains.fitnessGain);
  }

  while (player.xp >= player.level * 100) {
    player.xp -= player.level * 100;
    player.level += 1;
    player.energy = getPlayerMaxEnergy();
    addLog(`${player.name} reached level ${player.level}. Energy refilled.`);
  }
}

function showWorkoutPopup(event, gains) {
  const floor = els.floor;
  const rect = floor.getBoundingClientRect();
  let x;
  let y;

  if (event) {
    x = ((event.clientX - rect.left) / rect.width) * 100;
    y = ((event.clientY - rect.top) / rect.height) * 100;
  } else {
    const avatar = floor.querySelector(".player-avatar");
    x = Number.parseFloat(avatar?.style.left) || 50;
    y = Number.parseFloat(avatar?.style.top) || 50;
  }

  const popup = document.createElement("div");
  popup.className = "workout-popup";
  popup.style.left = `${Math.max(8, Math.min(92, x))}%`;
  popup.style.top = `${Math.max(10, Math.min(88, y))}%`;

  const chips = [
    { text: `-${gains.energyLost} Energy`, className: "loss" }
  ];
  if (gains.muscleGain > 0) {
    chips.push({ text: `+${gains.muscleGain} Muscle`, className: "muscle" });
  }
  if (gains.fitnessGain > 0) {
    chips.push({ text: `+${gains.fitnessGain} Fitness`, className: "fitness" });
  }
  if (gains.xpGain > 0) {
    chips.push({ text: `+${gains.xpGain} XP`, className: "xp" });
  }
  if (gains.leveledUp) {
    chips.push({ text: "LEVEL UP!", className: "levelup" });
  }
  if (gains.newPr) {
    chips.push({ text: `PR! ${gains.prLabel}`, className: "pr" });
  }

  popup.innerHTML = chips
    .map((chip, index) => `<span class="workout-chip ${chip.className}" style="--chip-delay:${index * 55}ms">${chip.text}</span>`)
    .join("");

  floor.append(popup);
  requestAnimationFrame(() => popup.classList.add("show"));
  window.setTimeout(() => popup.remove(), 1200);
}

function playWorkoutFeedback() {
  els.floor.classList.add("workout-pulse");
  const avatar = els.floor.querySelector(".player-avatar");
  if (!avatar) return;
  avatar.classList.remove("working");
  void avatar.offsetWidth;
  avatar.classList.add("working");
}

function workoutRep(event) {
  const machine = getWorkoutMachine(state.player.activeMachine);
  if (!machine) return;

  const player = state.player;
  const weight = getMachineWeight(machine.id);
  if (!canLiftWeight(machine, weight)) {
    showAlertPopup("Not strong enough", "Build more muscle in this area before lifting that weight.");
    return;
  }

  const rep = calcRepGains(machine);
  if (player.energy < rep.energyCost) {
    dismountPlayer("exhausted");
    return;
  }

  const levelBefore = player.level;
  player.energy = Math.max(0, player.energy - rep.energyCost);
  applyRepGains(rep, machine);
  const newPr = updatePersonalRecord(machine.id, weight);

  const gains = {
    energyLost: rep.energyCost,
    muscleGain: rep.muscleGain,
    fitnessGain: rep.fitnessGain,
    xpGain: rep.xpGain,
    leveledUp: player.level > levelBefore,
    newPr,
    prLabel: getWeightLabel(machine, weight)
  };

  if (newPr) {
    addLog(`New PR on ${machine.name}: ${gains.prLabel}!`);
  }

  if (state.social?.player) {
    state.social.player.lastWorkout = {
      day: state.day,
      machine: machine.name,
      prLabel: gains.prLabel,
      xp: gains.xpGain,
      newPr: Boolean(newPr)
    };
  }
  const followerGain = randInt(0, 2) + (newPr ? randInt(3, 8) : 0) + (gains.leveledUp ? randInt(2, 6) : 0);
  socialGainFollowers("player", followerGain);

  const exhausted = player.energy <= 0;
  saveGame();
  render();
  playWorkoutFeedback();
  showWorkoutPopup(event, gains);

  if (exhausted) {
    window.setTimeout(() => dismountPlayer("exhausted"), 1000);
  }
}

function trainPlayer(action) {
  const player = state.player;
  if (action.cash > 0 && player.cash < action.cash) return;
  if (action.energy > 0 && player.energy < action.energy) return;

  player.cash -= Math.max(0, action.cash);
  player.cash += Math.max(0, -action.cash);
  player.energy = Math.max(0, Math.min(getPlayerMaxEnergy(), player.energy - action.energy));
  applyPlayerGains(action.muscle, action.fitness, action.xp);

  if (action.id === "rest" && player.activeMachine) {
    player.activeMachine = null;
  }

  if (action.id === "rest") {
    addLog(`${player.name} took a rest day, earned ${money(15)}, and recovered energy.`);
    socialTickForNewDay();
  } else {
    addLog(`${player.name} completed ${action.name}. Muscle ${player.muscle}, fitness ${player.fitness}, energy ${player.energy}.`);
  }
  if (player.energy <= 0 && player.activeMachine) {
    dismountPlayer("exhausted");
    return;
  }
  saveGame();
  render();
}

function restPlayerDay() {
  trainPlayer(playerActions.find((action) => action.id === "rest"));
  state.day += 1;
  socialTickForNewDay();
}

function renderFloor() {
  if (state.gameMode === "player") {
    renderPlayerFloor();
    return;
  }

  els.floor.innerHTML = "";

  for (const item of upgrades) {
    const roomFloor = getRoomFloor(item);
    if (roomFloor !== state.currentFloor) continue;
    
    const unlocked = isUnlocked(item);
    const zone = document.createElement("div");
    zone.className = `zone ${item.level > 0 ? "active" : ""} ${unlocked ? "" : "locked"}`;
    zone.style.left = `${item.x}%`;
    zone.style.top = `${item.y}%`;
    zone.style.width = `${item.w}%`;
    zone.style.height = `${item.h}%`;
    const reqLabel = rebirthRequirementLabel(item);
    zone.innerHTML = unlocked
      ? `${item.name}<br>Lv ${item.level}`
      : `${item.name}<br><span class="zone-rebirth-req">${reqLabel}</span>`;
    els.floor.append(zone);
  }

  const visiblePeople = Math.min(34, Math.max(3, state.members));
  for (let i = 0; i < visiblePeople; i += 1) {
    const person = document.createElement("div");
    person.className = "person";
    person.style.left = `${8 + Math.random() * 82}%`;
    person.style.top = `${14 + Math.random() * 70}%`;
    person.style.background = i % 3 === 0 ? "var(--cash)" : i % 3 === 1 ? "var(--yellow)" : "var(--accent)";
    els.floor.append(person);
  }
}

function positionPlayerAvatar(avatar) {
  if (!avatar) return;
  const machine = getWorkoutMachine(state.player.activeMachine);
  if (machine) {
    avatar.style.left = `${machine.avatarLeft}%`;
    avatar.style.top = `${machine.avatarTop}%`;
    avatar.classList.add("on-machine");
    avatar.dataset.pose = machine.type;
    return;
  }

  avatar.style.left = "46%";
  avatar.style.top = "82%";
  avatar.classList.remove("on-machine");
  avatar.removeAttribute("data-pose");
}

function getPlayerFloorAreaLabels(floor) {
  if (floor <= 1) {
    return [
      { label: "Free Weights", x: 3, y: 4, w: 30 },
      { label: "Cardio", x: 35, y: 4, w: 28 },
      { label: "Power Platform", x: 67, y: 4, w: 28 },
      { label: "Squat Zone", x: 3, y: 47, w: 30 },
      { label: "Cable Station", x: 35, y: 47, w: 28 },
      { label: "Row Zone", x: 67, y: 47, w: 28 }
    ];
  }
  if (floor <= 4) {
    return [
      { label: "Tier II — Strength", x: 3, y: 4, w: 30 },
      { label: "Tier II — Cardio", x: 35, y: 4, w: 28 },
      { label: "Tier II — Power", x: 67, y: 4, w: 28 },
      { label: "Tier II — Legs", x: 3, y: 47, w: 30 },
      { label: "Tier II — Arms", x: 35, y: 47, w: 28 },
      { label: "Tier II — Engine", x: 67, y: 47, w: 28 }
    ];
  }
  if (floor === 5) {
    return [
      { label: "Elite Strength Wing", x: 2, y: 2, w: 32 },
      { label: "Endurance Lab", x: 34, y: 2, w: 32 },
      { label: "Combat Pit", x: 66, y: 2, w: 32 },
      { label: "Core & Posterior", x: 2, y: 32, w: 32 },
      { label: "Sculpt Studio", x: 34, y: 32, w: 32 },
      { label: "Elite Expansion", x: 2, y: 62, w: 94 }
    ];
  }
  if (floor === 6) {
    return [
      { label: "Power Foundry", x: 2, y: 2, w: 32 },
      { label: "Engine Room", x: 34, y: 2, w: 32 },
      { label: "Explosive Training", x: 66, y: 2, w: 32 },
      { label: "Advanced Strength Deck", x: 2, y: 32, w: 94 }
    ];
  }
  if (floor === 7) {
    return [
      { label: "Premium Recovery", x: 2, y: 2, w: 32 },
      { label: "Future Lab", x: 34, y: 2, w: 32 },
      { label: "Bio Performance", x: 66, y: 2, w: 32 },
      { label: "Championship Deck", x: 2, y: 32, w: 94 }
    ];
  }
  return [
    { label: "Skyline Cardio", x: 2, y: 2, w: 94 },
    { label: "Endgame Arena", x: 2, y: 62, w: 94 }
  ];
}

function renderPlayerFloor() {
  els.floor.innerHTML = "";
  els.floor.className = "floor player-gym-floor";
  if (state.player.activeMachine) {
    els.floor.classList.add("is-using-machine");
  }

  const areaLabels = getPlayerFloorAreaLabels(state.playerCurrentFloor);

  for (const area of areaLabels) {
    const label = document.createElement("div");
    label.className = "gym-area-label";
    label.style.left = `${area.x}%`;
    label.style.top = `${area.y}%`;
    label.style.width = `${area.w}%`;
    label.textContent = area.label;
    els.floor.append(label);
  }

  for (const machine of workoutMachines) {
    const machineFloor = getMachineFloor(machine);
    if (machineFloor !== state.playerCurrentFloor) continue;
    
    const mounted = state.player.activeMachine === machine.id;
    const canUse = state.player.energy >= getRepEnergyCost(machine);
    const meetsLevel = !machine.minLevel || state.player.level >= machine.minLevel;
    const station = document.createElement("button");
    station.type = "button";
    station.className = `workout-machine machine-${machine.type} ${mounted ? "mounted" : ""} ${canUse ? "" : "tired"} ${!meetsLevel ? "level-locked" : ""}`;
    station.dataset.machine = machine.id;
    station.style.left = `${machine.x}%`;
    station.style.top = `${machine.y}%`;
    station.style.width = `${machine.w}%`;
    station.style.height = `${machine.h}%`;
    station.setAttribute("aria-label", `${machine.name}. ${mounted ? "Currently using." : "Click to use."}`);
    station.innerHTML = `
      <span class="machine-icon">${machine.icon}</span>
      <span class="machine-name">${machine.name}</span>
      <span class="machine-area">${machine.area}</span>
      <span class="machine-muscle">${machine.muscleGroup}</span>
      <div class="machine-art" aria-hidden="true"></div>
      <span class="machine-cost">${!meetsLevel ? `<span class="machine-level-req">${playerLevelRequirementLabel(machine)}</span>` : `-${machine.energy} energy / rep`}</span>
    `;
    els.floor.append(station);
  }

  const hint = document.createElement("div");
  hint.className = state.player.activeMachine ? "workout-hint" : "workout-hint idle-hint";
  hint.textContent = state.player.activeMachine
    ? "Click the floor to workout"
    : "Click a machine to start training";
  els.floor.append(hint);

  const lifter = document.createElement("div");
  lifter.className = `player-avatar ${state.player.activeMachine ? "working" : "idle"}`;
  positionPlayerAvatar(lifter);
  els.floor.append(lifter);
}

function handlePlayerFloorClick(event) {
  if (state.gameMode !== "player") return;

  const machineButton = event.target.closest(".workout-machine");
  if (machineButton) {
    mountMachine(machineButton.dataset.machine);
    return;
  }

  if (state.player.activeMachine) {
    workoutRep(event);
  }
}

function setupPlayerFloorControls() {
  if (els.floor.dataset.playerBound === "true") return;
  els.floor.dataset.playerBound = "true";
  els.floor.addEventListener("click", handlePlayerFloorClick);
}

function renderShop(container, items) {
  container.innerHTML = "";
  for (const item of items) {
    const card = document.createElement("article");
    const unlocked = isUnlocked(item);
    card.className = `shop-card ${unlocked ? "" : "locked-card"}`;
    const itemCost = cost(item);
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon">${item.icon}</div>
        <div>
          <h3>${item.name}</h3>
          <small>${item.description}</small>
        </div>
      </div>
      <div class="buy-row">
        <span class="level">${unlocked ? `Level ${item.level}` : (rebirthRequirementLabel(item) || "Locked")}</span>
        <button class="buy-button" ${!unlocked || state.cash < itemCost ? "disabled" : ""}>${unlocked ? money(itemCost) : "Locked"}</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => buy(item));
    container.append(card);
  }
}

function renderPlayerBuffs() {
  if (!els.playerBuffList) return;
  pruneExpiredBuffs();
  const buffs = state.player.activeBuffs || [];
  if (!buffs.length) {
    els.playerBuffList.innerHTML = `<p class="buff-empty">No active potions. Buy one below for a 5-minute boost.</p>`;
    return;
  }

  const now = Date.now();
  els.playerBuffList.innerHTML = buffs.map((buff) => {
    const potion = getPotionById(buff.potionId);
    return `
      <article class="buff-pill">
        <div>
          <strong>${buff.name}</strong>
          <span>${potion?.description || "Active boost"}</span>
        </div>
        <em>${formatBuffTime(buff.expiresAt - now)}</em>
      </article>
    `;
  }).join("");
}

function renderPlayerShop() {
  if (!els.playerPotionList) return;
  renderPlayerBuffs();

  els.playerPotionList.innerHTML = "";
  const cooldownMs = 5 * 60 * 60 * 1000;
  for (const potion of playerPotions) {
    const canAfford = state.gems >= potion.gemCost;
    const activeBuff = state.player.activeBuffs.find((buff) => buff.potionId === potion.id);
    const lastUsed = activeBuff?.lastUsed || state.potionCooldowns[potion.id];
    const onCooldown = lastUsed && Date.now() - lastUsed < cooldownMs;
    const cooldownRemaining = onCooldown ? Math.ceil((cooldownMs - (Date.now() - lastUsed)) / 60000) : 0;
    const card = document.createElement("article");
    card.className = `shop-card potion-card ${activeBuff ? "potion-active" : ""}`;
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon potion-icon">${potion.icon}</div>
        <div>
          <h3>${potion.name}</h3>
          <small>${potion.description}</small>
        </div>
      </div>
      <div class="buy-row">
        <span class="level">${onCooldown ? `Cooldown: ${cooldownRemaining}m` : activeBuff ? `Active ${formatBuffTime(activeBuff.expiresAt - Date.now())}` : `${potion.gemCost} gems`}</span>
        <button class="buy-button" ${canAfford && !onCooldown ? "" : "disabled"}>${potion.instant ? "Drink" : activeBuff ? "Refresh" : "Buy"}</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => buyPotion(potion));
    els.playerPotionList.append(card);
  }

  const cashHeading = document.createElement("div");
  cashHeading.className = "shop-section-title";
  cashHeading.textContent = "Counter picks (cash)";
  els.playerPotionList.append(cashHeading);

  for (const item of playerCashItems) {
    const canAfford = state.player.cash >= item.cashCost;
    const card = document.createElement("article");
    card.className = "shop-card potion-card";
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon potion-icon">${item.icon}</div>
        <div>
          <h3>${item.name}</h3>
          <small>${item.description}</small>
        </div>
      </div>
      <div class="buy-row">
        <span class="level">${money(item.cashCost)}</span>
        <button class="buy-button" ${canAfford ? "" : "disabled"}>Buy</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => buyPlayerCashItem(item));
    els.playerPotionList.append(card);
  }
}

function buildOwnerBuffsMarkup() {
  pruneExpiredOwnerBuffs();
  if (!state.ownerActiveBuffs || state.ownerActiveBuffs.length === 0) return "";
  const now = Date.now();
  return state.ownerActiveBuffs.map((buff) => {
    const potion = getOwnerPotionById(buff.potionId);
    return `
      <article class="buff-pill">
        <div>
          <strong>${buff.name}</strong>
          <span>${potion?.description || "Active boost"}</span>
        </div>
        <em>${formatBuffTime(buff.expiresAt - now)}</em>
      </article>
    `;
  }).join("");
}

function renderOwnerShop() {
  const buffMarkup = buildOwnerBuffsMarkup();
  const emptyActive = `<p class="buff-empty">No active potions. Buy one below for a 5-minute boost.</p>`;

  const useGemsPanel = state.gameMode === "owner" && els.ownerPotionList;
  const potionContainer = useGemsPanel ? els.ownerPotionList : els.playerPotionList;
  if (!potionContainer) return;

  if (useGemsPanel && els.ownerBuffList) {
    els.ownerBuffList.innerHTML = buffMarkup || emptyActive;
    potionContainer.innerHTML = "";
  } else {
    potionContainer.innerHTML = buffMarkup || emptyActive;
  }

  const cooldownMs = 5 * 60 * 60 * 1000;
  for (const potion of ownerPotions) {
    const canAfford = state.gems >= potion.gemCost;
    const activeBuff = state.ownerActiveBuffs.find((buff) => buff.potionId === potion.id);
    const lastUsed = activeBuff?.lastUsed || state.ownerPotionCooldowns[potion.id];
    const onCooldown = lastUsed && Date.now() - lastUsed < cooldownMs;
    const cooldownRemaining = onCooldown ? Math.ceil((cooldownMs - (Date.now() - lastUsed)) / 60000) : 0;
    const card = document.createElement("article");
    card.className = `shop-card potion-card ${activeBuff ? "potion-active" : ""}`;
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon potion-icon">${potion.icon}</div>
        <div>
          <h3>${potion.name}</h3>
          <small>${potion.description}</small>
        </div>
      </div>
      <div class="buy-row">
        <span class="level">${onCooldown ? `Cooldown: ${cooldownRemaining}m` : activeBuff ? `Active ${formatBuffTime(activeBuff.expiresAt - Date.now())}` : `${potion.gemCost} gems`}</span>
        <button class="buy-button" ${canAfford && !onCooldown ? "" : "disabled"}>${activeBuff ? "Refresh" : "Buy"}</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => buyOwnerPotion(potion));
    potionContainer.append(card);
  }
}

function renderPlayerActions() {
  els.playerActions.innerHTML = "";
  const machine = getWorkoutMachine(state.player.activeMachine);
  if (machine) {
    const rep = calcRepGains(machine);
    const status = document.createElement("article");
    status.className = "shop-card machine-status-card";
    status.innerHTML = `
      <div class="shop-main">
        <div class="icon">${machine.type.slice(0, 3).toUpperCase()}</div>
        <div>
          <h3>On ${machine.name}</h3>
          <small>Click the gym floor to workout. You hop off automatically at 0 energy.</small>
        </div>
      </div>
      <div class="chain-details">
        <span>${getWeightLabel(machine, getMachineWeight(machine.id))}</span>
        <span>-${rep.energyCost} energy / rep</span>
        <span>+${rep.muscleGain} muscle</span>
        <span>+${rep.fitnessGain} fitness</span>
        <span>+${rep.xpGain} XP</span>
        <span>PR: ${(state.player.personalRecords[machine.id] || 0) > 0 ? getWeightLabel(machine, state.player.personalRecords[machine.id]) : "—"}</span>
      </div>
    `;
    els.playerActions.append(status);

    if (machine.weightable || machine.intensity) {
      const weight = getMachineWeight(machine.id);
      const pr = state.player.personalRecords[machine.id] || machine.defaultWeight;
      const maxLift = machine.intensity ? machine.maxIntensity : getMaxLift(machine);
      const unit = machine.intensity ? "level" : "lbs";
      const weightCard = document.createElement("article");
      weightCard.className = "shop-card weight-controls-card";
      weightCard.innerHTML = `
        <div class="panel-title">
          <h3>${machine.intensity ? "Intensity" : "Weight"}</h3>
          <p>Max ${machine.intensity ? "level" : "lift"}: ${machine.intensity ? maxLift : `${maxLift} lbs`}</p>
        </div>
        <div class="weight-controls">
          <button type="button" class="tab weight-btn" data-weight-delta="-1">−</button>
          <strong class="weight-display">${getWeightLabel(machine, weight)}</strong>
          <button type="button" class="tab weight-btn" data-weight-delta="1">+</button>
        </div>
        <p class="weight-pr-line">PR: <strong>${getWeightLabel(machine, pr)}</strong></p>
      `;
      weightCard.querySelector('[data-weight-delta="-1"]').addEventListener("click", () => changeMachineWeight(machine.id, -1));
      weightCard.querySelector('[data-weight-delta="1"]').addEventListener("click", () => changeMachineWeight(machine.id, 1));
      els.playerActions.append(weightCard);
    }
  }

  for (const action of playerActions) {
    const canUse = (action.cash <= 0 || state.player.cash >= action.cash) && (action.energy <= 0 || state.player.energy >= action.energy);
    const card = document.createElement("article");
    card.className = "shop-card";
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon">${action.icon}</div>
        <div>
          <h3>${action.name}</h3>
          <small>${action.description}</small>
        </div>
      </div>
      <div class="chain-details">
        <span>${action.energy > 0 ? `-${action.energy}` : `+${Math.abs(action.energy)}`} energy</span>
        <span>+${action.muscle} muscle</span>
        <span>+${action.xp} XP</span>
      </div>
      <div class="buy-row">
        <span class="level">${action.cash > 0 ? money(action.cash) : action.cash < 0 ? `Earn ${money(Math.abs(action.cash))}` : "Free"}</span>
        <button class="buy-button" ${canUse ? "" : "disabled"}>${action.id === "rest" ? "Rest" : "Train"}</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => {
      if (action.id === "rest") {
        state.day += 1;
      }
      trainPlayer(action);
    });
    els.playerActions.append(card);
  }

  const xpNeeded = state.player.level * 100;
  const pct = Math.min(100, Math.round((state.player.xp / xpNeeded) * 100));
  els.playerXpBar.style.width = `${pct}%`;
  els.playerXpText.textContent = `${state.player.xp}/${xpNeeded} XP`;
}

function renderLeaderboard() {
  const entries = [{ name: getPlayerName(), reputation: state.reputation, members: state.members, player: true }, ...rivals]
    .sort((a, b) => rankScore(b) - rankScore(a));

  els.leaderboard.innerHTML = entries.map((entry, index) => `
    <article class="rank-card ${entry.player ? "player-rank" : ""}">
      <strong>#${index + 1}</strong>
      <div>
        <h3>${entry.name}</h3>
        <span>${entry.reputation} rep / ${entry.members} members</span>
      </div>
    </article>
  `).join("");
}

function renderLog() {
  els.log.innerHTML = state.log.map((entry) => `<li>${entry}</li>`).join("");
}

function renderMood() {
  if (state.gameMode === "player") {
    const machine = getWorkoutMachine(state.player.activeMachine);
    if (machine) {
      const rep = calcRepGains(machine);
      els.mood.textContent = `On the ${machine.name} — click the floor to workout (${rep.energyCost} energy per rep).`;
    } else if (state.player.energy < 20) {
      els.mood.textContent = "Energy is low. Rest for $15, or hit the Shop for boosts and counter snacks.";
    } else if (state.player.level >= 5) {
      els.mood.textContent = "Pick a station on the floor — bench, treadmill, deadlift, and more.";
    } else {
      els.mood.textContent = "Click a machine to hop on, then click the floor to train.";
    }
    els.stars.textContent = `${"*".repeat(Math.min(5, state.player.level))}${"-".repeat(Math.max(0, 5 - state.player.level))}`;
    return;
  }

  const required = rebirthRequirement();
  const rating = Math.max(1, Math.min(5, Math.ceil(state.reputation / Math.max(20, required / 5))));
  els.stars.textContent = `${"*".repeat(rating)}${"-".repeat(5 - rating)}`;

  if (state.reputation >= required) {
    els.mood.textContent = "Your gym is ready to rebirth. Cash out the legacy and start stronger.";
  } else if (state.cash < 0) {
    els.mood.textContent = "Bills are biting harder now. Tune prices or open carefully before buying more.";
  } else if (areaRank() === 1) {
    els.mood.textContent = "You are the top gym in the area. Hold the spot or rebirth when ready.";
  } else {
    els.mood.textContent = `Area rank #${areaRank()}. Beat the rival gyms while pushing toward ${required} reputation.`;
  }
}

function switchDietMode(mode) {
  state.player.dietMode = mode;
  
  // Adjust calorie target based on diet mode
  if (mode === "bulk") {
    state.player.maxCalories = 3500;
  } else if (mode === "cut") {
    state.player.maxCalories = 2000;
  } else {
    state.player.maxCalories = 3000;
  }
  
  saveGame();
  render();
  addLog(`Diet mode changed to ${mode}. Calorie target: ${state.player.maxCalories} kcal.`);
}

function eatFood(foodId) {
  const food = foodItems.find((item) => item.id === foodId);
  if (!food) return;

  if (state.player.cash < food.cashCost) {
    addLog(`Not enough cash for ${food.name}.`);
    return;
  }

  state.player.cash -= food.cashCost;
  state.player.calories = Math.min(state.player.maxCalories, state.player.calories + food.calories);
  
  // Calculate weight and body fat changes based on diet mode
  let weightChange = food.calories / 3500; // ~3500 calories = 1 lb
  let bodyFatChange = 0;
  
  if (state.player.dietMode === "bulk") {
    // Bulk: gain weight, some muscle, some fat
    weightChange *= 1.2;
    bodyFatChange = weightChange * 0.3;
  } else if (state.player.dietMode === "cut") {
    // Cut: lose weight, lose fat, preserve muscle
    weightChange *= 0.8;
    bodyFatChange = weightChange * 0.7;
  } else {
    // Maintain: balanced
    bodyFatChange = weightChange * 0.5;
  }
  
  state.player.weight = Math.max(100, state.player.weight + weightChange);
  state.player.bodyFat = Math.max(5, Math.min(40, state.player.bodyFat + bodyFatChange));
  
  if (food.muscle > 0) {
    state.player.muscle += food.muscle;
  }
  if (food.fitness > 0) {
    state.player.fitness += food.fitness;
  }

  addLog(`Ate ${food.name}. +${food.calories} kcal. Weight: ${state.player.weight.toFixed(1)} lbs, Body Fat: ${state.player.bodyFat.toFixed(1)}%.`);
  saveGame();
  render();
}

function renderFoodList() {
  const foodList = document.getElementById("foodList");
  if (!foodList) return;

  foodList.innerHTML = foodItems.map((food) => `
    <button class="buy-button" onclick="eatFood('${food.id}')">
      <strong>${food.name}</strong>
      <span>${food.description}</span>
      <span class="cost">${money(food.cashCost)}</span>
      <span class="calories">${food.calories} kcal</span>
    </button>
  `).join("");
}

function renderCalorieBar() {
  const calorieBar = document.getElementById("calorieBar");
  const calorieText = document.getElementById("calorieText");
  if (!calorieBar || !calorieText) return;

  const percentage = (state.player.calories / state.player.maxCalories) * 100;
  calorieBar.style.width = `${percentage}%`;
  calorieText.textContent = `${state.player.calories}/${state.player.maxCalories} kcal | ${state.player.weight.toFixed(1)} lbs | ${state.player.bodyFat.toFixed(1)}% BF`;
}

function renderDietButtons() {
  document.querySelectorAll(".diet-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.diet === state.player.dietMode);
  });
}

function applyModeUI() {
  const playerMode = state.gameMode === "player";
  const playerTabs = new Set(["train", "shop", "food", "gems", "events", "social"]);
  const ownerTabs = new Set(["upgrades", "staff", "leaderboard", "rebirth", "gems", "chain", "events", "shop", "social"]);
  document.body.classList.toggle("player-mode", playerMode);
  els.characterBtn?.classList.toggle("hidden", !playerMode);
  document.querySelectorAll(".owner-only").forEach((el) => el.classList.toggle("hidden", playerMode));
  document.querySelectorAll(".player-only").forEach((el) => el.classList.toggle("hidden", !playerMode));
  document.querySelectorAll(".tabs .tab").forEach((tab) => {
    const tabName = tab.dataset.tab;
    const visible = playerMode ? playerTabs.has(tabName) : ownerTabs.has(tabName);
    tab.classList.toggle("hidden", !visible);
  });

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    const panelName = panel.id.replace("Panel", "");
    const visible = playerMode ? playerTabs.has(panelName) : ownerTabs.has(panelName);
    panel.classList.toggle("hidden", !visible);
  });

  const activeTab = document.querySelector(".tabs .tab.active");
  if (!activeTab || activeTab.classList.contains("hidden")) {
    document.querySelectorAll(".tabs .tab").forEach((tab) => tab.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.remove("active"));
    const defaultTab = document.querySelector(playerMode ? '.tabs [data-tab="train"]' : '.tabs [data-tab="upgrades"]');
    if (defaultTab) {
      defaultTab.classList.add("active");
      const panel = document.getElementById(`${defaultTab.dataset.tab}Panel`);
      if (panel) panel.classList.add("active");
    }
  }
}

function renderRebirth() {
  const required = rebirthRequirement();
  els.rebirthRequirement.textContent = `${required} rep`;
  els.rebirthBoost.textContent = `+${Math.round((rebirthMultiplier() - 1) * 100)}%`;
  els.rebirthButton.disabled = state.reputation < required;
  els.rebirthButton.textContent = state.reputation >= required ? "Rebirth Gym" : `${required - state.reputation} Rep Needed`;
  const rebirthNotification = document.getElementById("rebirthNotification");
  if (rebirthNotification) {
    rebirthNotification.classList.toggle("visible", state.reputation >= required);
  }
}

function renderRecovery() {
  if (canUseRecovery()) {
    els.recoveryButton.disabled = false;
    els.recoveryButton.textContent = "Run Promo";
    els.recoveryText.textContent = "Get emergency cash and members. Costs 4 reputation and has a 5-day cooldown.";
    return;
  }

  els.recoveryButton.disabled = true;
  if (state.cash >= 0) {
    els.recoveryButton.textContent = "Locked";
    els.recoveryText.textContent = "Available when your cash drops below $0.";
  } else {
    els.recoveryButton.textContent = `${state.recoveryCooldown} Days`;
    els.recoveryText.textContent = "Emergency promo is cooling down. Debt mode still lowers operating costs.";
  }
}

function renderGems() {
  const secondsLeft = 3600 - state.playedSeconds;
  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  const nextMilestone = repGemMilestones.find((milestone) => {
    const key = `${state.rebirths}:${milestone.rep}`;
    return state.reputation < milestone.rep || !state.claimedRepGemMilestones.includes(key);
  });
  const canClaimDaily = state.lastDailyGemDate !== todayKey();

  if (els.gems) els.gems.textContent = state.gems;
  if (els.gemPanelTotal) els.gemPanelTotal.textContent = state.gems;
  if (els.hourlyGemTimer) els.hourlyGemTimer.textContent = `${minutes}:${seconds}`;
  if (els.hourlyGemText) els.hourlyGemText.textContent = "Stay in game to earn 1 gem every hour.";
  if (els.dailyGemButton) els.dailyGemButton.disabled = !canClaimDaily;
  if (els.dailyGemButton) els.dailyGemButton.textContent = canClaimDaily ? "Claim +3" : "Claimed";
  if (els.dailyGemText) els.dailyGemText.textContent = canClaimDaily
    ? "Claim 3 gems once per day."
    : "Come back tomorrow for 3 more gems.";

  if (nextMilestone) {
    const key = `${state.rebirths}:${nextMilestone.rep}`;
    if (state.reputation >= nextMilestone.rep && !state.claimedRepGemMilestones.includes(key)) {
      if (els.repGemText) els.repGemText.textContent = `${nextMilestone.rep} reputation reward is ready. Open or upgrade once to collect.`;
      if (els.repGemNext) els.repGemNext.textContent = `+${nextMilestone.gems}`;
    } else {
      if (els.repGemText) els.repGemText.textContent = `Reach ${nextMilestone.rep} reputation to earn ${nextMilestone.gems} gems.`;
      if (els.repGemNext) els.repGemNext.textContent = `${Math.max(0, nextMilestone.rep - state.reputation)} rep`;
    }
  } else {
    if (els.repGemText) els.repGemText.textContent = "All current reputation gem milestones are claimed for this rebirth.";
    if (els.repGemNext) els.repGemNext.textContent = "Done";
  }
}

function renderChain() {
  const unlocked = chainUnlocked();
  const totals = chainTotals();
  els.chainPanelText.textContent = unlocked
    ? "Acquire satellite gyms that cashflow through every rebirth. Use Details to read the full site brief before you buy."
    : `Reach rebirth 10 to unlock chain ownership. Current rebirth: ${state.rebirths}/10.`;
  els.chainSummary.innerHTML = `
    <article>
      <span>Owned Gyms</span>
      <strong>${totals.count}</strong>
    </article>
    <article>
      <span>Daily Chain Income</span>
      <strong>${money(totals.income)}</strong>
    </article>
    <article>
      <span>Daily Chain Rep</span>
      <strong>+${totals.rep}</strong>
    </article>
  `;

  els.chainList.innerHTML = "";
  for (const gym of chainGyms) {
    const owned = ownsChainGym(gym);
    const available = chainGymAvailable(gym);
    const canAfford = state.cash >= gym.cashCost && state.gems >= gym.gemCost;
    let priceLabel = "Unlocks at Rebirth 10";
    if (unlocked) {
      if (!available && gym.minRebirth != null) {
        priceLabel = `Rebirth ${gym.minRebirth}+`;
      } else {
        priceLabel = `${money(gym.cashCost)} + ${gym.gemCost} gems`;
      }
    }
    const card = document.createElement("article");
    card.className = `shop-card chain-gym-card ${unlocked ? "" : "locked-card"} ${owned ? "owned-card" : ""}`;
    card.innerHTML = `
      <div class="shop-main">
        <div class="icon">${gym.icon}</div>
        <div>
          <h3>${gym.name}</h3>
          <small>${gym.description}</small>
        </div>
      </div>
      <div class="chain-details">
        <span>${money(gym.income)}/day</span>
        <span>+${gym.members} members</span>
        <span>+${gym.rep} rep/day</span>
      </div>
      <div class="buy-row chain-buy-row">
        <button type="button" class="chain-info-button">Details</button>
        <span class="level">${priceLabel}</span>
        <button class="buy-button" ${!available || owned || !canAfford ? "disabled" : ""}>${owned ? "Owned" : unlocked ? "Buy" : "Locked"}</button>
      </div>
    `;
    card.querySelector(".chain-info-button").addEventListener("click", () => openChainGymModal(gym));
    card.querySelector(".buy-button").addEventListener("click", (e) => {
      e.stopPropagation();
      buyChainGym(gym);
    });
    els.chainList.append(card);
  }
}

function render() {
  applyModeUI();
  if (els.gymName) els.gymName.textContent = getPlayerName();
  if (els.accountBadge) els.accountBadge.textContent = state.user ? state.user.email : "Guest";
  if (state.gameMode === "player") {
    if (els.cashLabel) els.cashLabel.textContent = "Cash";
    if (els.membersLabel) els.membersLabel.textContent = "Muscle";
    if (els.repLabel) els.repLabel.textContent = "Energy";
    if (els.dayLabel) els.dayLabel.textContent = "Day";
    if (els.rebirthLabel) els.rebirthLabel.textContent = "Level";
    if (els.cash) els.cash.textContent = money(state.player.cash);
    if (els.members) els.members.textContent = state.player.muscle;
    if (els.rep) els.rep.textContent = `${state.player.energy}/${getPlayerMaxEnergy()}`;
    if (els.day) els.day.textContent = state.day;
    if (els.rebirths) els.rebirths.textContent = state.player.level;
    updateNewDayButton();
    if (els.modeSwitch) els.modeSwitch.textContent = "Owner Mode";
    renderPlayerActions();
    renderPlayerShop();
    renderFoodList();
    renderCalorieBar();
    renderDietButtons();
  } else {
    if (els.cashLabel) els.cashLabel.textContent = "Cash";
    if (els.membersLabel) els.membersLabel.textContent = "Members";
    if (els.repLabel) els.repLabel.textContent = "Reputation";
    if (els.dayLabel) els.dayLabel.textContent = "Day";
    if (els.rebirthLabel) els.rebirthLabel.textContent = "Rebirths";
    if (els.cash) els.cash.textContent = money(state.cash);
    if (els.members) els.members.textContent = state.members;
    if (els.rep) els.rep.textContent = `${state.reputation}/${rebirthRequirement()}`;
    if (els.day) els.day.textContent = state.day;
    if (els.rebirths) els.rebirths.textContent = state.rebirths;
    updateNewDayButton();
    if (els.modeSwitch) els.modeSwitch.textContent = "Player Mode";
    if (els.price) els.price.value = state.price;
    if (els.priceValue) els.priceValue.textContent = `${money(state.price)}/day`;
    renderShop(els.upgrades, upgrades);
    renderShop(els.staff, staff);
    renderOwnerShop();
  }
  renderFloor();
  if (state.gameMode === "player") {
    updatePlayerFloorButtons();
    setupPlayerFloorControls();
  } else {
    updateFloorButtons();
  }
  renderLeaderboard();
  renderLog();
  renderMood();
  renderRebirth();
  renderRecovery();
  renderGems();
  renderChain();
  renderCustomerRequests();
  renderSocial();
}

document.querySelectorAll(".tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tabs .tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`${tab.dataset.tab}Panel`).classList.add("active");
  });
});

document.querySelectorAll("#floorControls .floor-button").forEach((button) => {
  button.addEventListener("click", () => {
    const floor = parseInt(button.dataset.floor);
    switchFloor(floor);
  });
});

document.querySelectorAll("#playerFloorControls .floor-button").forEach((button) => {
  button.addEventListener("click", () => {
    const floor = parseInt(button.dataset.floor);
    switchPlayerFloor(floor);
  });
});

document.querySelectorAll(".diet-button").forEach((button) => {
  button.addEventListener("click", () => {
    switchDietMode(button.dataset.diet);
  });
});

els.authTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    selectedAuth = tab.dataset.auth;
    els.authTabs.forEach((button) => button.classList.remove("active"));
    tab.classList.add("active");
    
    if (selectedAuth === "login") {
      els.authEyebrow.textContent = "Welcome back";
      els.authTitle.textContent = "Log In";
      els.authSubmit.textContent = "Log In";
      els.nameLabel.classList.add("hidden");
      els.gymNameInput.required = false;
      els.authNote.textContent = "Enter your credentials to load your saved progress.";
    } else {
      els.authEyebrow.textContent = "First day as owner";
      els.authTitle.textContent = "Create Your Gym";
      els.authSubmit.textContent = "Sign Up";
      els.nameLabel.classList.remove("hidden");
      els.gymNameInput.required = true;
      els.authNote.textContent = "Every new account starts as a gym owner. Player Mode unlocks in the tutorial.";
    }
  });
});

els.price.addEventListener("input", (event) => {
  state.price = Number(event.target.value);
  saveGame();
  renderMood();
  els.priceValue.textContent = `${money(state.price)}/day`;
});

els.newDay.addEventListener("click", () => {
  if (dayInProgress || Date.now() < newDayCooldownUntil) return;
  if (state.gameMode === "player") {
    state.day += 1;
    trainPlayer(playerActions.find((action) => action.id === "rest"));
    return;
  }
  openDay();
});
els.modeSwitch.addEventListener("click", () => {
  state.gameMode = state.gameMode === "player" ? "owner" : "player";
  if (state.gameMode === "owner") {
    state.player.activeMachine = null;
  }
  if (!state.player.name) {
    state.player.name = "Rookie Lifter";
  }
  addLog(`Switched to ${state.gameMode === "player" ? "Player Mode" : "Owner Mode"}.`);
  saveGame();
  render();
  setupPlayerFloorControls();
});
els.rebirthButton.addEventListener("click", rebirth);
els.recoveryButton.addEventListener("click", emergencyRecovery);
els.dailyGemButton.addEventListener("click", claimDailyGems);

els.signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = els.emailInput.value.trim();
  const password = els.passwordInput.value;
  
  if (selectedAuth === "login") {
    try {
      await auth.signInWithEmailAndPassword(email, password);
      // onAuthStateChanged handles loading data and UI updates
    } catch (error) {
      alert("Login failed: " + error.message);
    }
  } else {
    handlingNewSignupTutorial = true;
    try {
      const userCredential = await auth.createUserWithEmailAndPassword(email, password);
      const userId = userCredential.user.uid;

      const enteredName = els.gymNameInput.value.trim();
      const gymName = enteredName || "Iron District";
      state.gameMode = "owner";
      state.gymName = gymName;
      state.player.name = "Rookie Lifter";
      state.tutorialProgress = defaultTutorialProgress();
      state.tutorialComplete = false;
      state.user = { uid: userId, email: email };
      state.log = [`You opened ${gymName} with cheap mirrors, old plates, and a very brave dream.`];

      await saveGame();
      hideAuthOverlay("signup-complete");
      render();
      startTutorial("new-account", "signup-form-submit", "owner");
    } catch (error) {
      alert("Signup failed: " + error.message);
    } finally {
      handlingNewSignupTutorial = false;
    }
  }
});

if (els.newTutorialClose) {
  els.newTutorialClose.addEventListener("click", () => {
    hideTutorial({ markComplete: true, trigger: "tutorial-close-button" });
  });
}
if (els.newTutorialSkip) els.newTutorialSkip.addEventListener("click", skipTutorial);
if (els.newTutorialBack) els.newTutorialBack.addEventListener("click", prevTutorialStep);
if (els.newTutorialNext) els.newTutorialNext.addEventListener("click", nextTutorialStep);
if (els.newTutorialTryPlayer) {
  els.newTutorialTryPlayer.addEventListener("click", tryPlayerModeFromTutorial);
}
if (els.replayTutorialButton) {
  els.replayTutorialButton.addEventListener("click", () => {
    console.log("[Tutorial] Replay Tutorial button clicked", { fn: "replayTutorialButton-click" });
    closeSettingsModal();
    replayTutorial("replayTutorialButton-click");
  });
} else {
  console.warn("[Tutorial] #replayTutorialButton not found in DOM");
}

auth.onAuthStateChanged(async (user) => {
  if (user) {
    console.log("[Auth] Signed in", { email: user.email, uid: user.uid, fn: "onAuthStateChanged" });
    state.user = { uid: user.uid, email: user.email };
    if (els.accountBadge) els.accountBadge.textContent = user.email;
    if (els.settingsEmail) els.settingsEmail.textContent = user.email;

    if (handlingNewSignupTutorial || isTutorialVisible) {
      console.log("[Auth] Skipping overlay changes — new-account tutorial in progress");
      return;
    }

    const hasSave = await loadGame();
    hideTutorial({ markComplete: false, trigger: "auth-state-signed-in" });
    if (hasSave) {
      hideAuthOverlay("auth-state-existing-save");
      render();
    } else {
      // First-time login with no saved data — initialize fresh state
      resetGlobalArrays();
      Object.assign(state, JSON.parse(JSON.stringify(startingState)));
      state.rebirths = 0;
      state.user = { uid: user.uid, email: user.email };
      state.tutorialComplete = false;
      state.tutorialProgress = defaultTutorialProgress();
      state.ownerActiveBuffs = [];
      state.potionCooldowns = {};
      state.ownerPotionCooldowns = {};
      state.currentFloor = 1;
      state.playerCurrentFloor = 1;
      state.log = ["You opened Iron District with cheap mirrors, old plates, and a very brave dream."];
      normalizeState();
      await saveGame();
      hideAuthOverlay("auth-state-new-save");
      render();
    }
  } else {
    console.log("[Auth] Signed out", { fn: "onAuthStateChanged" });
    resetGlobalArrays();
    Object.assign(state, JSON.parse(JSON.stringify(startingState)));
    state.rebirths = 0;
    state.user = null;
    state.tutorialComplete = false;
    state.tutorialProgress = defaultTutorialProgress();
    state.ownerActiveBuffs = [];
    state.potionCooldowns = {};
    state.ownerPotionCooldowns = {};
    state.currentFloor = 1;
    state.playerCurrentFloor = 1;
    state.log = ["You opened Iron District with cheap mirrors, old plates, and a very brave dream."];
    if (els.accountBadge) els.accountBadge.textContent = "Guest";
    hideTutorial({ markComplete: false, trigger: "auth-state-signed-out" });
    showAuthOverlay("auth-state-signed-out");
  }
});

els.characterBtn?.addEventListener("click", openCharacterModal);
els.characterModalClose.addEventListener("click", closeCharacterModal);
els.settingsButton.addEventListener("click", openSettingsModal);
els.settingsModalClose.addEventListener("click", closeSettingsModal);
els.logoutButton.addEventListener("click", logout);
els.resetGameButton.addEventListener("click", resetGame);
els.characterModal?.addEventListener("click", (event) => {
  if (event.target === els.characterModal) closeCharacterModal();
});
els.settingsModal?.addEventListener("click", (event) => {
  if (event.target === els.settingsModal) closeSettingsModal();
});

els.chainGymModalClose?.addEventListener("click", closeChainGymModal);
els.chainGymModal?.addEventListener("click", (event) => {
  if (event.target === els.chainGymModal) closeChainGymModal();
});

setupPlayerFloorControls();
setupSocialUI();
render();
setInterval(tickPlayTime, 1000);

window.addEventListener("beforeunload", () => {
  if (auth.currentUser && state.user) {
    saveGame();
  }
});
