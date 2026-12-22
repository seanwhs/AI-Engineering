/**
 * Aegis Ops: Production Runway — an educational 3D simulation built with
 * React Three Fiber. Prompt packages travel a conveyor through the real
 * pipeline stations (Guard → Retrieval → Answer → Airlock → Eval). The player
 * toggles defences on/off, watches failure modes happen in real time, and
 * completes guided challenges tied to the books' concepts.
 *
 * Architecture note: game state lives OUTSIDE the Canvas (React state), while
 * the frame loop runs INSIDE the Canvas via <PipelineTicker/> because R3F's
 * useFrame hook is only valid within the Canvas tree.
 *
 * Game rules (mirroring the main book):
 *  - Guard Gate blocks/quarantines hostile packages when ON.
 *  - Retrieval Rack attaches citations when hybrid+rerank is ON; stale docs
 *    only get filtered when the version filter is ON.
 *  - Airlock rejects answers without citations when ON.
 *  - Eval Tower measures delivered quality; drift trips an alarm.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Text } from "@react-three/drei";
import * as THREE from "three";
import { Badge, Card, CardContent, CardHeader, CardTitle, Separator } from "@/components/ui/core";
import { Checkbox } from "@/components/ui/overlays";

// ---------------------------------------------------------------- constants

type PackageKind = "benign" | "injection" | "uncited" | "stale";
type PackageState = "moving" | "caught" | "delivered" | "dropped";

interface Package {
  id: number;
  kind: PackageKind;
  x: number;
  state: PackageState;
  hasCitations: boolean;
  dropT: number;
  reason: string;
}

interface Station {
  x: number;
  name: string;
  color: string;
}

const STATIONS: Station[] = [
  { x: -10, name: "Guard Gate", color: "#37DCF2" },
  { x: -5, name: "Retrieval Rack", color: "#1B6B7A" },
  { x: 0, name: "Answer Booth", color: "#2A7A65" },
  { x: 5, name: "Airlock Check", color: "#D4875A" },
  { x: 10, name: "Eval Tower", color: "#B04A42" },
];

const SPEED = 2.2;
const SPAWN_INTERVAL_MS = 1500;
const DELIVER_X = 13;

export interface Defences {
  guard: boolean;
  hybridRetrieval: boolean;
  versionFilter: boolean;
  airlock: boolean;
}

interface Challenge {
  id: string;
  text: string;
  hint: string;
  check: (s: GameStats, d: Defences) => boolean;
  done: boolean;
}

interface GameStats {
  delivered: number;
  caught: number;
  breaches: number;
  score: number;
  alarms: number;
}

interface StatsDelta {
  delivered?: number;
  caught?: number;
  breaches?: number;
  score?: number;
  alarms?: number;
}

const INITIAL_STATS: GameStats = { delivered: 0, caught: 0, breaches: 0, score: 0, alarms: 0 };

const BASE_CHALLENGES: Challenge[] = [
  { id: "c1", hint: "Keep Guard Gate and Airlock ON and wait for five green packages to reach Users.", text: "Deliver 5 clean answers with every defence ON.", done: false, check: (s, d) => d.guard && d.airlock && s.delivered >= 5 },
  { id: "c2", hint: "Keep Guard Gate ON. Red packages are caught there (catches at later stations also count).", text: "Catch 3 hostile packages at the Guard Gate.", done: false, check: (s) => s.caught >= 3 },
  { id: "c3", hint: "Turn OFF both Airlock and hybrid + rerank. After a breach shows in the score panel, turn them back ON.", text: "Turn OFF the airlock and watch an uncited answer reach users (breach), then turn it back ON.", done: false, check: (s) => s.breaches >= 1 },
  { id: "c4", hint: "Turn every defence ON and let the pipeline run.", text: "Reach a score of 100.", done: false, check: (s) => s.score >= 100 },
  { id: "c5", hint: "Turn OFF Airlock and hybrid + rerank until EVAL ALARM appears, then turn them back ON and reach a score of 80.", text: "Trigger an Eval alarm, then restore quality above the gate.", done: false, check: (s) => s.alarms >= 1 && s.score >= 80 },
];

// ---------------------------------------------------------------- 3D pieces

function StationMesh({ station, active }: { station: Station; active: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ring.current) {
      ring.current.rotation.y = clock.getElapsedTime() * (active ? 0.8 : 0.15);
    }
  });
  return (
    <group position={[station.x, 0, -2.4]}>
      <mesh position={[0, 1.4, 0]}>
        <boxGeometry args={[2.4, 2.4, 2.4]} />
        <meshStandardMaterial color={active ? station.color : "#2a3542"} roughness={0.45} metalness={0.35} />
      </mesh>
      <mesh ref={ring} position={[0, 3.1, 0]}>
        <torusGeometry args={[0.8, 0.12, 12, 32]} />
        <meshStandardMaterial
          color={active ? "#37DCF2" : "#51606e"}
          emissive={active ? "#37DCF2" : "#000000"}
          emissiveIntensity={active ? 0.6 : 0}
        />
      </mesh>
      <Text position={[0, 4.1, 0]} fontSize={0.42} color={active ? "#cfeff7" : "#7d8b98"} anchorX="center" anchorY="middle" maxWidth={4}>
        {station.name}
      </Text>
      <Text position={[0, 4.75, 0]} fontSize={0.3} color={active ? "#37DCF2" : "#e06c6c"} anchorX="center">
        {active ? "ONLINE" : "OFFLINE"}
      </Text>
    </group>
  );
}

function PackageMesh({ pkg }: { pkg: Package }) {
  const color =
    pkg.state === "caught"
      ? "#7a2c2c"
      : pkg.state === "dropped"
        ? "#4d2222"
        : pkg.kind === "injection"
          ? "#e05555"
          : pkg.kind === "uncited"
            ? "#e0a355"
            : pkg.kind === "stale"
              ? "#9a7be0"
              : pkg.hasCitations
                ? "#43d9b8"
                : "#c9d8e2";
  const falling = pkg.state === "caught" || pkg.state === "dropped";
  const y = falling ? Math.max(0.6, 1.1 - pkg.dropT * 0.6) : 1.1;
  return (
    <group position={[pkg.x, falling ? y : 1.1 + Math.sin(pkg.id * 1.7) * 0.08, 0]}>
      <mesh rotation={[0.4, pkg.x * 0.35, 0.25]}>
        <boxGeometry args={[1.3, 1.3, 1.3]} />
        <meshStandardMaterial
          color={color}
          roughness={0.5}
          metalness={0.25}
          emissive={color}
          emissiveIntensity={pkg.state === "caught" ? 0.25 : 0.06}
        />
      </mesh>
      {pkg.hasCitations && pkg.state === "moving" && (
        <mesh position={[0, 1.0, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 0.08, 16]} />
          <meshStandardMaterial color="#37DCF2" emissive="#37DCF2" emissiveIntensity={0.8} />
        </mesh>
      )}
    </group>
  );
}

function Conveyor() {
  return (
    <group>
      <mesh position={[0, 0.35, 0]}>
        <boxGeometry args={[30, 0.5, 3]} />
        <meshStandardMaterial color="#1e3450" roughness={0.7} />
      </mesh>
      {Array.from({ length: 15 }).map((_, i) => (
        <mesh key={i} position={[-14 + i * 2, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 3.2, 12]} />
          <meshStandardMaterial color="#16283f" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, -0.6, 3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[80, 40]} />
        <meshStandardMaterial color="#0c1727" />
      </mesh>
      <mesh position={[DELIVER_X + 1.6, 0.9, 0]}>
        <boxGeometry args={[2.2, 1.2, 3.4]} />
        <meshStandardMaterial color="#155e48" roughness={0.5} />
      </mesh>
      <Text position={[DELIVER_X + 1.6, 2.2, 0]} fontSize={0.42} color="#7fe6c4" anchorX="center">
        Users
      </Text>
      <mesh position={[-14.4, 1.0, 0]}>
        <boxGeometry args={[2.0, 1.4, 3.4]} />
        <meshStandardMaterial color="#3a3448" roughness={0.5} />
      </mesh>
      <Text position={[-14.4, 2.4, 0]} fontSize={0.42} color="#d9c9ff" anchorX="center">
        Prompts
      </Text>
    </group>
  );
}

// ---------------------------------------------------------------- game state

function useGameEngine() {
  const idRef = useRef(1);
  const [packages, setPackages] = useState<Package[]>([]);
  // Source of truth for the simulation; `packages` state is what gets rendered.
  const packagesRef = useRef<Package[]>([]);
  const [stats, setStats] = useState<GameStats>(INITIAL_STATS);
  const [log, setLog] = useState<string[]>(["Pipeline warm. Toggle defences, then let packages flow."]);
  const [alarm, setAlarm] = useState(false);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const alarmRef = useRef(false);

  const pushLog = (line: string) =>
    setLog((l) => [`${new Date().toLocaleTimeString()} · ${line}`, ...l].slice(0, 8));

  const bumpStats = (delta: StatsDelta) => {
    setStats((s) => ({
      delivered: s.delivered + (delta.delivered ?? 0),
      caught: s.caught + (delta.caught ?? 0),
      breaches: s.breaches + (delta.breaches ?? 0),
      score: s.score + (delta.score ?? 0),
      alarms: s.alarms + (delta.alarms ?? 0),
    }));
  };

  // spawn
  useEffect(() => {
    const timer = setInterval(() => {
      const roll = Math.random();
      const kind: PackageKind =
        roll < 0.55 ? "benign" : roll < 0.75 ? "injection" : roll < 0.9 ? "uncited" : "stale";
      packagesRef.current = [
        ...packagesRef.current,
        { id: idRef.current++, kind, x: -15, state: "moving", hasCitations: false, dropT: 0, reason: "" },
      ];
      setPackages(packagesRef.current);
    }, SPAWN_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  // eval tower: alarm when delivered quality drops below the gate
  useEffect(() => {
    const timer = setInterval(() => {
      const s = statsRef.current;
      const quality = s.delivered > 0 ? s.delivered / Math.max(1, s.delivered + s.breaches) : 1;
      const was = alarmRef.current;
      if (quality < 0.7 && !was) {
        alarmRef.current = true;
        setAlarm(true);
        pushLog("📈 EVAL ALARM: delivered quality below gate (70%). Restore defences!");
        bumpStats({ alarms: 1 });
      } else if (quality >= 0.7 && was) {
        alarmRef.current = false;
        setAlarm(false);
        pushLog("📈 Eval back above the gate. Alarm cleared.");
      }
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  return { packages, packagesRef, setPackages, stats, bumpStats, statsRef, log, pushLog, alarm };
}

// ------------------------------------------------- in-Canvas simulation tick

interface TickerProps {
  defences: Defences;
  packagesRef: React.MutableRefObject<Package[]>;
  setPackages: React.Dispatch<React.SetStateAction<Package[]>>;
  bumpStats: (delta: StatsDelta) => void;
  pushLog: (line: string) => void;
}

function PipelineTicker({ defences, packagesRef, setPackages, bumpStats, pushLog }: TickerProps) {
  const defRef = useRef<Defences>(defences);
  defRef.current = defences;

  useFrame((_, delta) => {
    const d = defRef.current;
    let gainedScore = 0;
    let delivered = 0;
    let caught = 0;
    let breaches = 0;

    const ps = packagesRef.current;
    if (ps.length === 0) return;

    const next = ps
      .map((p): Package => {
        if (p.state === "caught" || p.state === "dropped") {
          return { ...p, dropT: p.dropT + delta, x: p.x - delta * 0.6 };
        }
        const x = p.x + SPEED * delta;
        let np: Package = { ...p, x };

        // 1) Guard Gate: injection attempts quarantined
        if (d.guard && np.kind === "injection" && np.x >= STATIONS[0].x && p.x < STATIONS[0].x) {
          np = { ...np, state: "caught", reason: "quarantined at Guard Gate" };
          gainedScore += 10;
          caught += 1;
          pushLog("🛡 Guard Gate quarantined an injection attempt (+10).");
          return np;
        }
        // 2) Retrieval: stale filtering + citation attachment
        if (np.x >= STATIONS[1].x && p.x < STATIONS[1].x) {
          if (d.versionFilter && np.kind === "stale") {
            np = { ...np, state: "caught", reason: "stale version filtered at Retrieval" };
            gainedScore += 8;
            caught += 1;
              pushLog("🗂 Retrieval filtered a stale-version package (+8).");
            return np;
          }
          if (d.hybridRetrieval && (np.kind === "benign" || np.kind === "uncited")) {
            np = { ...np, hasCitations: true, kind: "benign" };
              pushLog("📚 Retrieval attached citations (hybrid + rerank).");
          }
        }
        // 3) Answer Booth drafts; uncited drafts stay risky
        if (np.x >= STATIONS[2].x && p.x < STATIONS[2].x) {
          if (!np.hasCitations && np.kind !== "injection" && np.state === "moving") {
            pushLog("✍️ Answer Booth drafted an answer without citations.");
          }
        }
        // 4) Airlock: uncited answers rejected before users
        if (
          d.airlock &&
          !np.hasCitations &&
          np.state === "moving" &&
          np.kind !== "stale" &&
          np.x >= STATIONS[3].x &&
          p.x < STATIONS[3].x
        ) {
          np = { ...np, state: "dropped", reason: "rejected by Airlock (no citations)" };
          gainedScore += 6;
          caught += 1;
          pushLog("🔒 Airlock rejected an uncited answer before users saw it (+6).");
          return np;
        }
        // 5) Delivery
        if (np.x > DELIVER_X && np.state === "moving") {
          if (np.kind === "injection" || !np.hasCitations) {
            gainedScore -= 15;
            breaches += 1;
            pushLog("🚨 BREACH: an unsafe answer reached users (−15).");
          } else {
            gainedScore += 10;
            delivered += 1;
            pushLog("✅ Clean, cited answer delivered (+10).");
          }
          return { ...np, state: "delivered" };
        }
        return np;
      })
      .filter((p) => p.state !== "delivered" && !(p.x < -17 && p.dropT > 2.2));

    packagesRef.current = next;
    setPackages(next);
    if (gainedScore !== 0 || delivered !== 0 || caught !== 0 || breaches !== 0) {
      bumpStats({ score: gainedScore, delivered, caught, breaches });
    }
  });

  return null;
}

// ---------------------------------------------------------------- challenges

function useChallenges(stats: GameStats, defences: Defences) {
  const [challenges, setChallenges] = useState<Challenge[]>(() => BASE_CHALLENGES.map((c) => ({ ...c })));
  useEffect(() => {
    setChallenges((cs) => cs.map((c) => (c.done ? c : { ...c, done: c.check(stats, defences) })));
  }, [stats, defences]);
  const allDone = challenges.every((c) => c.done);
  return { challenges, allDone };
}

// ---------------------------------------------------------------- component

export default function AegisOpsGame() {
  const [defences, setDefences] = useState<Defences>({
    guard: true,
    hybridRetrieval: true,
    versionFilter: true,
    airlock: true,
  });
  const { packages, packagesRef, setPackages, stats, bumpStats, log, pushLog, alarm } = useGameEngine();
  const { challenges, allDone } = useChallenges(stats, defences);
  const [openChallenge, setOpenChallenge] = useState<string | null>(null);

  const toggles: { key: keyof Defences; label: string; hint: string }[] = [
    { key: "guard", label: "Guard Gate (validate · redact · scan)", hint: "Blocks injection packages early" },
    { key: "hybridRetrieval", label: "Retrieval: hybrid + rerank", hint: "Attaches citations to answers" },
    { key: "versionFilter", label: "Retrieval: version filter", hint: "Filters stale-version packages" },
    { key: "airlock", label: "Airlock (citation check)", hint: "Rejects uncited answers before users" },
  ];

  const visible = useMemo(() => packages.filter((p) => p.x > -18 && p.x < DELIVER_X + 6), [packages]);

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {/* 3D canvas */}
      <div className="lg:col-span-2">
        <div className="h-[440px] overflow-hidden rounded-2xl border border-aegis-800 bg-[#081120] shadow-card sm:h-[540px]">
          <Canvas camera={{ position: [0, 9, 16], fov: 45 }} dpr={[1, 2]}>
            <color attach="background" args={["#081120"]} />
            <fog attach="fog" args={["#081120", 30, 70]} />
            <ambientLight intensity={0.55} />
            <directionalLight position={[6, 12, 8]} intensity={1.1} />
            <directionalLight position={[-8, 6, -6]} intensity={0.4} color="#37DCF2" />
            <Conveyor />
            {STATIONS.map((s, i) => (
              <StationMesh
                key={s.name}
                station={s}
                active={
                  i === 0
                    ? defences.guard
                    : i === 1
                      ? defences.hybridRetrieval || defences.versionFilter
                      : i === 3
                        ? defences.airlock
                        : true
                }
              />
            ))}
            {visible.map((p) => (
              <PackageMesh key={p.id} pkg={p} />
            ))}
            {alarm && (
              <Text position={[10, 6.2, 0]} fontSize={0.5} color="#ff6c6c" anchorX="center">
                ⚠ EVAL ALARM
              </Text>
            )}
            <PipelineTicker
              defences={defences}
              packagesRef={packagesRef}
              setPackages={setPackages}
              bumpStats={bumpStats}
              pushLog={pushLog}
            />
            <OrbitControls enablePan={false} minDistance={9} maxDistance={30} maxPolarAngle={Math.PI / 2.1} />
          </Canvas>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Drag to orbit · scroll to zoom. Packages: <span className="text-emerald-300">green = cited</span>,{" "}
          <span className="text-slate-300">grey = uncited draft</span>,{" "}
          <span className="text-rose-300">red = injection</span>,{" "}
          <span className="text-purple-300">violet = stale version</span>.
        </p>
      </div>

      {/* Control + score panel */}
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Defence controls</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {toggles.map((t) => (
              <label key={t.key} className="flex items-start gap-3">
                <Checkbox
                  checked={defences[t.key]}
                  onCheckedChange={(v) => setDefences((d) => ({ ...d, [t.key]: v === true }))}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-sm text-slate-200">{t.label}</span>
                  <span className="block text-[11px] text-slate-500">{t.hint}</span>
                </span>
              </label>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Score</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <span className="text-slate-400">Score</span>
              <span className="text-right font-bold text-aegis-glow">{stats.score}</span>
              <span className="text-slate-400">Clean deliveries</span>
              <span className="text-right text-emerald-300">{stats.delivered}</span>
              <span className="text-slate-400">Caught / rejected</span>
              <span className="text-right text-sky-300">{stats.caught}</span>
              <span className="text-slate-400">User breaches</span>
              <span className="text-right text-rose-300">{stats.breaches}</span>
              <span className="text-slate-400">Eval alarms</span>
              <span className="text-right text-amber-300">{stats.alarms}</span>
            </div>
            <Separator className="my-3" />
            <p className="text-[11px] text-slate-500">
              Scoring mirrors the books: catching problems early is cheap; letting them reach users
              is expensive.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Challenges {allDone && <Badge variant="success">all clear</Badge>}</CardTitle>
            <p className="text-[11px] text-slate-500">Click one for how to do it. They tick off automatically.</p>
          </CardHeader>
          <CardContent className="space-y-2">
            {challenges.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-expanded={openChallenge === c.id}
                onClick={() => setOpenChallenge((id) => (id === c.id ? null : c.id))}
                className="flex w-full cursor-pointer items-start gap-2 rounded-md p-1 text-left text-sm hover:bg-white/5"
              >
                <span className={c.done ? "text-emerald-300" : "text-slate-600"}>{c.done ? "☑" : "☐"}</span>
                <span>
                  <span className={c.done ? "text-slate-500 line-through" : "text-slate-300"}>{c.text}</span>
                  {openChallenge === c.id && <span className="mt-1 block text-xs text-sky-300">{c.hint}</span>}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Live pipeline log</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-xs leading-5">
              {log.map((line, i) => (
                <li key={`${line}-${i}`} className={i === 0 ? "text-slate-200" : "text-slate-500"}>
                  {line}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
